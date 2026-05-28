import path from 'path'
import { NextResponse } from 'next/server'
import { buildLessonPrepPrompt, buildAnswerOnlyPrompt } from '@/lib/prompts'
import { mapLimit } from '@/lib/concurrency'
import { requireOwnerScope } from '@/lib/owner'
import { enforceDemoAILimit } from '@/lib/demo-rate-limit'
import { extractDocxWithMedia, extractTextFromPDF, inlineImagePlaceholders } from '@/lib/docx-media'
import { transcribeImageWithFigures, isImageUpload, stripMathDelimiters } from '@/lib/vision'
import { inferEquationsInText } from '@/lib/infer-equations'
import { ocrAllInText } from '@/lib/formula-ocr'
import { streamAIText, callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { sanitizeFormulaPlaceholders } from '@/lib/sanitize-formula'
import { logger } from '@/lib/logger'

/**
 * 备课文档解析（SSE 流式）
 *
 * 输入：multipart/form-data，字段 file（PDF / DOCX）
 *
 * 事件：
 *   event: meta      data: { subject, grade, material_type }
 *   event: summary   data: { text }
 *   event: items     data: { new: [LessonItem, ...] }
 *   event: done      data: { total }
 *   event: error     data: { message }
 *
 * 教师视角批注 schema：
 *   { question_text, knowledge_point, standard_answer,
 *     difficulty, teaching_focus, common_mistakes[], suggested_approach }
 */

interface LessonItem {
  question_text: string
  knowledge_point: string
  standard_answer: string
  difficulty: number
  teaching_focus: string
  common_mistakes: string[]
  suggested_approach: string
}

const VALID_MATERIAL_TYPES = new Set(['exam', 'textbook', 'notes'])

/**
 * 修复配图 markdown：解析 AI 偶尔会把 ![图N](url) 改坏成 !(url) / [图N](url) / 裸 url。
 * 只要题干里出现 lesson_figures 的图片 URL，不论被改成什么样，统一规整成标准 ![图](url)，
 * 这样前端 QuestionText 一定能渲染出图。
 */
function fixFigureMarkdown(text: string): string {
  return text.replace(
    /!?\s*(?:\[[^\]]*\])?\s*[(（]?\s*(\/uploads\/lesson_figures\/[A-Za-z0-9_/.-]+?\.(?:png|jpe?g|webp))\s*[)）]?/g,
    '\n\n![图]($1)\n\n',
  )
}

function hydrateItem(raw: Record<string, unknown>): LessonItem | null {
  // 兜底：即便结构化 AI 把变量包成 \( a \) / \[ x \]，也剥掉定界符。
  // 只用 stripMathDelimiters（不动花括号 / \xxx 命令），避免误删题干里合法的 {} 或集合记号。
  // 用公共 sanitizeFormulaPlaceholders（带 `(?<!!)` 后顾），不会吞 markdown image ![公式](url) 里的 [公式]。
  const question_text =
    typeof raw.question_text === 'string'
      ? sanitizeFormulaPlaceholders(fixFigureMarkdown(stripMathDelimiters(raw.question_text.trim())))
      : ''
  if (!question_text) return null
  // 所有字符串字段都跑一遍 sanitize（AI 可能在任何字段塞 fabricated 占位符）
  const sanitize = (v: unknown) => typeof v === 'string' ? sanitizeFormulaPlaceholders(v) : ''
  return {
    question_text,
    knowledge_point: sanitize(raw.knowledge_point),
    standard_answer: sanitize(raw.standard_answer),
    difficulty: typeof raw.difficulty === 'number' ? raw.difficulty : 3,
    teaching_focus: sanitize(raw.teaching_focus),
    common_mistakes: Array.isArray(raw.common_mistakes)
      ? raw.common_mistakes.filter((x): x is string => typeof x === 'string').map(sanitizeFormulaPlaceholders)
      : [],
    suggested_approach: sanitize(raw.suggested_approach),
  }
}

// 从 buffer 抽取所有已完整的 {...question_text...} item 对象（启发式正则）
function extractCompleteItems(buffer: string): Record<string, unknown>[] {
  const flat = buffer.replace(/[\n\r\t]+/g, ' ')
  const re = /\{[^{}]*"question_text"\s*:\s*"(?:[^"\\]|\\.)*"[^{}]*(?:"common_mistakes"\s*:\s*\[[^\]]*\])?[^{}]*\}/g
  const out: Record<string, unknown>[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(flat)) !== null) {
    try {
      const obj = JSON.parse(m[0]) as Record<string, unknown>
      if (typeof obj.question_text === 'string' && obj.question_text) out.push(obj)
    } catch { /* 这条还没结束 */ }
  }
  return out
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(request: Request) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const demoBlock = enforceDemoAILimit(request)
  if (demoBlock) return demoBlock

  let rawText: string
  let imagesBaseUrl: string | null = null
  let imgExtMap: Record<number, string> = {}
  let eqMap: Record<number, string> = {}
  let answerKeyHint = ''
  try {
    const formData = await request.formData()

    // 支持多份文件：同一份材料的多页，按上传顺序合并成一份解析
    const uploads = formData.getAll('file').filter((f): f is File => f instanceof File && f.size > 0)
    if (uploads.length === 0) {
      return NextResponse.json({ error: '请上传文件' }, { status: 400 })
    }
    const MAX_SIZE = 20 * 1024 * 1024
    for (const f of uploads) {
      if (f.size > MAX_SIZE) {
        return NextResponse.json({ error: `文件「${f.name}」超过 20MB` }, { status: 413 })
      }
      const n = f.name.toLowerCase()
      if (!n.endsWith('.pdf') && !n.endsWith('.docx') && !isImageUpload(n, f.type || '')) {
        return NextResponse.json({ error: `「${f.name}」格式不支持，仅支持 PDF / Word / 图片` }, { status: 400 })
      }
    }

    // 可选：教师上传的答案/解析 → 作为 AI 解析参考
    const answerKeyRaw = formData.get('answer_key')
    if (typeof answerKeyRaw === 'string' && answerKeyRaw.trim()) {
      try {
        const obj = JSON.parse(answerKeyRaw) as Record<string, string>
        const lines: string[] = []
        const keys = Object.keys(obj).sort((a, b) => parseInt(a) - parseInt(b))
        for (const k of keys) {
          if (obj[k]) lines.push(`第 ${k} 题：${obj[k]}`)
        }
        if (lines.length > 0) {
          answerKeyHint = lines.join('\n')
        }
      } catch { /* ignore */ }
    }

    // 配图裁剪落盘目录（本次解析共用一个时间戳目录）
    const figTs = Date.now()
    const figureDir = path.join(process.cwd(), 'public', 'uploads', 'lesson_figures', String(figTs))
    const figureUrlBase = `/uploads/lesson_figures/${figTs}`

    // 单个文件提取文本：PDF 转写、图片走「识别 + 配图裁剪」、DOCX 走 zip 解析
    const extractOne = async (file: File, idx: number): Promise<string> => {
      const fileName = file.name.toLowerCase()
      const bytes = await file.arrayBuffer()
      if (fileName.endsWith('.pdf')) {
        return extractTextFromPDF(new Uint8Array(bytes))
      }
      if (isImageUpload(fileName, file.type || '')) {
        // 图片：识别文字 + 把配图裁下来内联回题干
        return transcribeImageWithFigures(
          Buffer.from(bytes),
          file.type || 'image/png',
          figureDir,
          figureUrlBase,
          `p${idx}`,
        )
      }
      const result = await extractDocxWithMedia(Buffer.from(bytes), 'lesson')
      return result.rawText
    }

    if (uploads.length === 1) {
      // 单份：保留原行为，DOCX 还能还原内嵌图片 [图片N] 占位符
      const file = uploads[0]
      const fileName = file.name.toLowerCase()
      if (fileName.endsWith('.docx')) {
        const result = await extractDocxWithMedia(Buffer.from(await file.arrayBuffer()), 'lesson')
        rawText = result.rawText
        imagesBaseUrl = result.imagesBaseUrl
        imgExtMap = result.imgExtMap
        eqMap = result.eqMap
      } else {
        rawText = await extractOne(file, 0)
      }
    } else {
      // 多份：逐个提取文本，按页顺序拼成一份材料
      const parts: string[] = []
      for (let i = 0; i < uploads.length; i++) {
        const part = await extractOne(uploads[i], i)
        if (part.trim()) {
          parts.push(`【第 ${i + 1} 部分 / 共 ${uploads.length} 部分：${uploads[i].name}】\n${part}`)
        }
      }
      rawText = parts.join('\n\n')
    }

    if (!rawText.trim()) {
      return NextResponse.json({ error: '文档内容为空，无法提取文本' }, { status: 400 })
    }
    if (rawText.length > 50000) rawText = rawText.slice(0, 50000)

    // [图片N] / [公式N] → markdown 图片，让 question_text 自包含
    rawText = inlineImagePlaceholders(rawText, imagesBaseUrl, imgExtMap, eqMap)

    // 关键步骤：自动 OCR 所有公式图（gpt-5.5 vision），把 `![公式](url)` 替换成纯文字
    // 这样后续 AI 解析能看到完整文字题面（不再"看不见图"瞎补变量），
    // 同类题 / 深度解析 / 教师版导出全链路质量直接到位，用户也不用再手动点 OCR。
    try {
      const ocrResult = await ocrAllInText(rawText)
      rawText = ocrResult.newText
      if (ocrResult.ocrCount > 0) {
        logger.info(`[lesson-prep] 自动 OCR 完成：${ocrResult.ocrCount} 张公式图，回填 ${ocrResult.replacedCount} 处${ocrResult.failedCount > 0 ? `（${ocrResult.failedCount} 张失败保留原图）` : ''}`)
      }
    } catch (e) {
      logger.warn('[lesson-prep] 自动 OCR 失败（不阻塞）:', e)
    }

    // 兜底：OCR 失败的 [公式N] 占位符，再走一次纯文本 AI 推断
    if (rawText.includes('[公式')) {
      try {
        const inferred = await inferEquationsInText(rawText)
        rawText = inferred.rawText
      } catch (e) {
        logger.warn('[lesson-prep] 公式推断兜底失败，保留占位符:', e)
      }
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '读取文件失败' }, { status: 500 })
  }

  // 把答案 / 解析作为额外上下文塞进 prompt（如有）。
  // 注意语气：这是【绝对权威】的答案手册，不是"辅助"——AI 必须 100% 照抄不简化。
  const fullText = answerKeyHint
    ? `${rawText}

# 📋 教师提供的标准答案手册（绝对权威 · 必须 100% 照抄进 standard_answer）

${answerKeyHint}

# ⚠️ 关于以上答案手册的硬性规则

1. 上面每一条对应一道题，**standard_answer 字段必须 100% 照抄**，连一个字符都不要改
2. **严禁简化**：
   - 看到 "4/5" → 写 "4/5"，**不能**简化为 "5" 或写成小数
   - 看到 "√3" → 写 "√3"，**不能**算成 "1.73"
   - 看到 "60°" → 完整带单位，**不能**丢 °
3. **严禁合并 / 拆分多解**：答案是 "x=2 或 x=-2" 就完整照抄
4. **题号不在上面手册里的题**：standard_answer 留空字符串 ""，**不准你自己解题填进去**
5. 这份手册不要写进 question_text 字段（只用来填 standard_answer）`
    : rawText
  const prompt = buildLessonPrepPrompt(fullText)

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder()
      const write = (event: string, data: unknown) => {
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }

      let buffer = ''
      let metaEmitted = false
      let summaryEmitted = false
      let docSubject = ''
      let docGrade = ''
      let materialType = ''
      const emittedKeys = new Set<string>()
      const allEmittedItems: Array<{ key: string; item: LessonItem }> = []
      let emittedCount = 0

      const tryEmitMeta = () => {
        if (metaEmitted) return
        const sm = buffer.match(/"subject"\s*:\s*"((?:[^"\\]|\\.)*)"/)
        const gm = buffer.match(/"grade"\s*:\s*"((?:[^"\\]|\\.)*)"/)
        const tm = buffer.match(/"material_type"\s*:\s*"((?:[^"\\]|\\.)*)"/)
        if (sm) docSubject = sm[1]
        if (gm) docGrade = gm[1]
        if (tm && VALID_MATERIAL_TYPES.has(tm[1])) materialType = tm[1]
        if (sm && gm && tm) {
          metaEmitted = true
          write('meta', { subject: docSubject, grade: docGrade, material_type: materialType })
        }
      }

      const tryEmitSummary = () => {
        if (summaryEmitted) return
        // 匹配 "lesson_summary": "..."，要求引号闭合（出现下一个 "items" 或 } 前最后一个引号）
        // 流式时若 lesson_summary 字符串还没收完，匹配失败就跳过；下次再尝试
        const m = buffer.match(/"lesson_summary"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,/)
        if (m) {
          summaryEmitted = true
          // 把 JSON 转义还原（\n \" \\ 等）
          try {
            const text = JSON.parse('"' + m[1] + '"') as string
            write('summary', { text })
          } catch {
            write('summary', { text: m[1] })
          }
        }
      }

      const flushItems = () => {
        const found = extractCompleteItems(buffer)
        const fresh: LessonItem[] = []
        for (const obj of found) {
          const key = String(obj.question_text).slice(0, 60)
          if (emittedKeys.has(key)) continue
          const item = hydrateItem(obj)
          if (!item) continue
          emittedKeys.add(key)
          fresh.push(item)
          allEmittedItems.push({ key, item })
        }
        if (fresh.length) {
          emittedCount += fresh.length
          write('items', { new: fresh })
        }
      }

      const onDelta = (delta: string) => {
        buffer += delta
        tryEmitMeta()
        tryEmitSummary()
        flushItems()
      }

      try {
        await streamAIText(
          {
            prompt,
            system: '你是一位资深教研老师，做备课分析。严格按 JSON 输出，所有字符串内的双引号要转义。必须输出原文中每一道编号的题目，禁止漏题。',
            // 32k 防 26+ 题输出被截断（原 16k 实测 26 题偶尔截掉末尾几道）
            maxTokens: 32000,
            temperature: 0.2,
            json: true,
          },
          onDelta,
        )

        // 收尾：整体 JSON 兜底捕获 meta / summary / 最后一道 item
        try {
          const m = buffer.match(/\{[\s\S]*\}/)
          if (m) {
            const parsed = JSON.parse(m[0]) as {
              subject?: string
              grade?: string
              material_type?: string
              lesson_summary?: string
              items?: Record<string, unknown>[]
            }
            if (!metaEmitted) {
              docSubject = parsed.subject || ''
              docGrade = parsed.grade || ''
              materialType = parsed.material_type && VALID_MATERIAL_TYPES.has(parsed.material_type) ? parsed.material_type : ''
              metaEmitted = true
              write('meta', { subject: docSubject, grade: docGrade, material_type: materialType })
            }
            if (!summaryEmitted && parsed.lesson_summary) {
              summaryEmitted = true
              write('summary', { text: parsed.lesson_summary })
            }
            const arr = Array.isArray(parsed.items) ? parsed.items : []
            const tail: LessonItem[] = []
            for (const obj of arr) {
              const key = String(obj.question_text || '').slice(0, 60)
              if (!key || emittedKeys.has(key)) continue
              const item = hydrateItem(obj)
              if (!item) continue
              emittedKeys.add(key)
              tail.push(item)
            }
            if (tail.length) {
              emittedCount += tail.length
              write('items', { new: tail })
              for (const item of tail) {
                allEmittedItems.push({ key: item.question_text.slice(0, 60), item })
              }
            }
          }
        } catch { /* 兜底失败也不致命 */ }

        // ★ 答案 fallback：Mimo 没识别出 standard_answer 的题，用 gpt-5.5 单题问
        // 触发条件：OCR_OPENAI_* 配置好 + 有空答案的题
        const missingAnswers = allEmittedItems.filter(({ item }) =>
          item.question_text && (!item.standard_answer || !item.standard_answer.trim())
        )
        if (missingAnswers.length > 0) {
          logger.info(`[lesson-prep] ${missingAnswers.length}/${allEmittedItems.length} 道题 Mimo 没识别出答案，启动 fallback (gpt-5.5 → Mimo 单题)`)

          // gpt-5.5 单题问，含 503/429 限流重试（最多 3 次，间隔 5s/10s）
          const tryGpt55 = async (item: LessonItem): Promise<string> => {
            if (!process.env.OCR_OPENAI_BASE_URL || !process.env.OCR_OPENAI_API_KEY) return ''
            const OpenAI = (await import('openai')).default
            const fbClient = new OpenAI({
              baseURL: process.env.OCR_OPENAI_BASE_URL,
              apiKey: process.env.OCR_OPENAI_API_KEY,
              timeout: 60_000,
              maxRetries: 0,
            })
            const fbModel = process.env.OCR_OPENAI_MODEL || 'gpt-5.5'
            for (let attempt = 0; attempt <= 2; attempt++) {
              try {
                const completion = await fbClient.chat.completions.create({
                  model: fbModel,
                  messages: [
                    { role: 'system', content: '你是严谨的数学老师，只输出答案字符串。' },
                    { role: 'user', content: buildAnswerOnlyPrompt({ question_text: item.question_text, knowledge_point: item.knowledge_point }) },
                  ],
                  temperature: 0,
                  max_tokens: 60,
                })
                return (completion.choices[0]?.message?.content || '').trim().replace(/^["'`]+|["'`]+$/g, '').slice(0, 40)
              } catch (e) {
                const msg = e instanceof Error ? e.message : String(e)
                // 503/429/限流 → 等一会儿重试；其他错（4xx 参数错等）直接放弃
                if (/503|429|无可用账号|rate limit|too many requests|limit/i.test(msg) && attempt < 2) {
                  await new Promise(r => setTimeout(r, (attempt + 1) * 5000))
                  continue
                }
                throw e
              }
            }
            return ''
          }

          // Mimo 兜底单题问——gpt-5.5 失败时让 Mimo 再试。Mimo 整批解析没识别，但单题聚焦 prompt 可能行
          const tryMimo = async (item: LessonItem): Promise<string> => {
            try {
              const text = await callAIText({
                prompt: buildAnswerOnlyPrompt({ question_text: item.question_text, knowledge_point: item.knowledge_point }),
                system: '你是严谨的数学老师，只输出答案字符串。',
                maxTokens: 60,
                temperature: 0,
              })
              return text.trim().replace(/^["'`]+|["'`]+$/g, '').slice(0, 40)
            } catch (e) {
              logger.warn(`[lesson-prep] Mimo 兜底失败: ${e instanceof Error ? e.message : String(e)}`)
              return ''
            }
          }

          const isValidAnswer = (s: string) => !!s && !/^(无法|不确定|未知|无答案|空|没有|不知道)/.test(s)

          let gpt55OK = 0, mimoOK = 0, allFailed = 0
          await mapLimit(missingAnswers, 4, async ({ key, item }) => {
            // 第一选择：gpt-5.5
            let ans = ''
            try { ans = await tryGpt55(item) } catch (e) {
              logger.warn(`[lesson-prep] gpt-5.5 补答案失败 (key="${key.slice(0, 30)}..."): ${e instanceof Error ? e.message : String(e)}`)
            }
            if (isValidAnswer(ans)) {
              gpt55OK++
              write('answer_fill', { key, standard_answer: ans })
              return
            }
            // 第二选择：Mimo 单题兜底
            ans = await tryMimo(item)
            if (isValidAnswer(ans)) {
              mimoOK++
              write('answer_fill', { key, standard_answer: ans })
              return
            }
            allFailed++
          })
          logger.info(`[lesson-prep] fallback 完成：gpt-5.5 ${gpt55OK} 道，Mimo 兜底 ${mimoOK} 道，全部失败 ${allFailed} 道`)
        }

        // 漏题检测：扫 allEmittedItems 的题号（从 question_text 开头抠 "N." 或 "N、"），找缺号
        try {
          const nums = new Set<number>()
          let maxN = 0
          for (const { item } of allEmittedItems) {
            const m = item.question_text.match(/^\s*(\d{1,3})[．.、:：\s]/)
            if (m) {
              const n = parseInt(m[1], 10)
              if (n > 0 && n < 200) { nums.add(n); if (n > maxN) maxN = n }
            }
          }
          const missing: number[] = []
          for (let i = 1; i <= maxN; i++) if (!nums.has(i)) missing.push(i)
          if (missing.length > 0) {
            logger.warn(`[lesson-prep] ⚠️ AI 漏题：识别到最大题号 ${maxN}，但缺失 ${missing.length} 道（题号 ${missing.join(', ')}）。教师需手动补，或重新解析。`)
            write('warning', { type: 'missing_questions', maxN, missing, message: `AI 解析漏了 ${missing.length} 道题（题号 ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '...' : ''}）。可重新上传重试或手动添加。` })
          }
        } catch (e) {
          logger.warn(`[lesson-prep] 漏题扫描失败（不阻塞）: ${e instanceof Error ? e.message : String(e)}`)
        }

        write('done', { total: emittedCount })
        controller.close()
      } catch (err) {
        write('error', { message: friendlyAIError(err) })
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
