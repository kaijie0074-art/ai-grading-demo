import { NextResponse } from 'next/server'
import { buildDocumentParsePrompt } from '@/lib/prompts'
import { requireOwnerScope } from '@/lib/owner'
import { streamAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { takeUploadFile } from '@/lib/upload'
import { extractTextFromPDF, extractDocxWithMedia, inlineImagePlaceholders } from '@/lib/docx-media'
import { extractTextFromImage, isImageUpload } from '@/lib/vision'

/**
 * SSE 流式解析：边解析边推送，避免几分钟等待。
 *
 * 事件：
 *   event: meta       data: { subject, grade }
 *   event: questions  data: { new: [parsedQuestion, ...] }
 *   event: done       data: { total }
 *   event: error      data: { message }
 *
 * 输出 schema 已瘦身：AI 只返回核心字段，grading_criteria / common_errors 由后端补默认值。
 */

interface ParsedQuestion {
  subject: string
  grade: string
  knowledge_point: string
  question_text: string
  standard_answer: string
  grading_criteria: string
  difficulty: number
  common_errors: string[]
}

const DEFAULT_GRADING_CRITERIA = '答对得满分；答错或部分对按要点酌情扣分。'

function hydrate(raw: Record<string, unknown>, docSubject: string, docGrade: string): ParsedQuestion | null {
  const question_text = typeof raw.question_text === 'string' ? raw.question_text.trim() : ''
  const standard_answer = typeof raw.standard_answer === 'string' ? raw.standard_answer.trim() : ''
  if (!question_text || !standard_answer) return null
  return {
    subject: (typeof raw.subject === 'string' && raw.subject) ? raw.subject : docSubject,
    grade: (typeof raw.grade === 'string' && raw.grade) ? raw.grade : docGrade,
    knowledge_point: typeof raw.knowledge_point === 'string' ? raw.knowledge_point : '',
    question_text,
    standard_answer,
    grading_criteria: typeof raw.grading_criteria === 'string' && raw.grading_criteria
      ? raw.grading_criteria
      : DEFAULT_GRADING_CRITERIA,
    difficulty: typeof raw.difficulty === 'number' ? raw.difficulty : 3,
    common_errors: Array.isArray(raw.common_errors)
      ? raw.common_errors.filter((x): x is string => typeof x === 'string')
      : [],
  }
}

// 从已累积的 buffer 里抽取所有已完整的 {...question_text...} 对象
// 注意：这是启发式正则，question_text 里如果有 `{` `}` 会被跳过，最后一道由 stream end 兜底完整解析
function extractCompleteQuestions(buffer: string): { obj: Record<string, unknown>; rawText: string }[] {
  const flat = buffer.replace(/[\n\r\t]+/g, ' ')
  const re = /\{[^{}]*"question_text"\s*:\s*"(?:[^"\\]|\\.)*"[^{}]*\}/g
  const found: { obj: Record<string, unknown>; rawText: string }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(flat)) !== null) {
    try {
      const obj = JSON.parse(m[0]) as Record<string, unknown>
      if (typeof obj.question_text === 'string' && obj.question_text) {
        found.push({ obj, rawText: m[0] })
      }
    } catch { /* 这道还没结束就跳过 */ }
  }
  return found
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(request: Request) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  // 解析文件（同步快）
  let rawText: string
  try {
    const formData = await request.formData()
    const up = takeUploadFile(formData)
    if (!up.ok) return up.res
    const file = up.file
    if (!file) return NextResponse.json({ error: '请上传文件' }, { status: 400 })

    const fileName = file.name.toLowerCase()
    const isPDF = fileName.endsWith('.pdf')
    const isDocx = fileName.endsWith('.docx')
    const isImage = isImageUpload(fileName, file.type || '')
    if (!isPDF && !isDocx && !isImage) {
      return NextResponse.json({ error: '仅支持 PDF / Word / 图片' }, { status: 400 })
    }

    const bytes = await file.arrayBuffer()
    if (isPDF) {
      rawText = await extractTextFromPDF(new Uint8Array(bytes))
    } else if (isImage) {
      // 图片识别模式：vision 模型转写图片为文本，再走原解析流程
      rawText = await extractTextFromImage(Buffer.from(bytes).toString('base64'), file.type || 'image/png')
    } else {
      // 共用 docx-media 抽取（纯 JS 解 zip）。
      // 关键：必须把 [图片N]/[公式N] 占位符替换为 markdown 图片语法，让 AI 看到真实 URL
      //   ——否则 AI 看到的就是 "[图片1]" 字面量，问题 1：可能丢失；问题 2：即使保留，
      //   题库里的 question_text 也会含 "[图片N]" 字面量，而 questions 表没有 images_dir 字段，
      //   后续做题、错题本等渲染都拿不到 URL，等于这张图永远 404。
      const docx = await extractDocxWithMedia(Buffer.from(bytes), 'import_doc')
      rawText = inlineImagePlaceholders(docx.rawText, docx.imagesBaseUrl, docx.imgExtMap, docx.eqMap)
    }

    if (!rawText.trim()) {
      return NextResponse.json({ error: '文档内容为空，无法提取文本' }, { status: 400 })
    }
    if (rawText.length > 50000) rawText = rawText.slice(0, 50000)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '读取文件失败' }, { status: 500 })
  }

  const prompt = buildDocumentParsePrompt(rawText)

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder()
      const write = (event: string, data: unknown) => {
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`))
      }

      let buffer = ''
      let docSubject = ''
      let docGrade = ''
      let metaEmitted = false
      const emittedKeys = new Set<string>()
      let emittedCount = 0

      const flushNew = () => {
        if (!metaEmitted) {
          const sm = buffer.match(/"subject"\s*:\s*"((?:[^"\\]|\\.)*)"/)
          const gm = buffer.match(/"grade"\s*:\s*"((?:[^"\\]|\\.)*)"/)
          if (sm) docSubject = sm[1]
          if (gm) docGrade = gm[1]
          if (sm && gm) {
            metaEmitted = true
            write('meta', { subject: docSubject, grade: docGrade })
          }
        }
        const found = extractCompleteQuestions(buffer)
        const fresh: ParsedQuestion[] = []
        for (const { obj } of found) {
          const key = String(obj.question_text).slice(0, 60)
          if (emittedKeys.has(key)) continue
          const q = hydrate(obj, docSubject, docGrade)
          if (!q) continue
          emittedKeys.add(key)
          fresh.push(q)
        }
        if (fresh.length) {
          emittedCount += fresh.length
          write('questions', { new: fresh })
        }
      }

      try {
        await streamAIText(
          {
            prompt,
            system: '你是一位专业的教培机构老师，擅长从文档中提取题目。严格按 JSON 输出，所有字符串内的双引号要转义。',
            maxTokens: 16000,
            temperature: 0.1,
            json: true,
          },
          (delta) => {
            buffer += delta
            flushNew()
          },
        )

        // 收尾：流结束后，尝试整体 JSON 解析做兜底（捕获最后那道因正则失败漏掉的题）
        try {
          const m = buffer.match(/\{[\s\S]*\}/)
          if (m) {
            const parsed = JSON.parse(m[0]) as { subject?: string; grade?: string; questions?: Record<string, unknown>[] }
            if (!metaEmitted && (parsed.subject || parsed.grade)) {
              docSubject = parsed.subject || ''
              docGrade = parsed.grade || ''
              metaEmitted = true
              write('meta', { subject: docSubject, grade: docGrade })
            }
            const arr = Array.isArray(parsed.questions) ? parsed.questions : []
            const tail: ParsedQuestion[] = []
            for (const obj of arr) {
              const key = String(obj.question_text || '').slice(0, 60)
              if (!key || emittedKeys.has(key)) continue
              const q = hydrate(obj, docSubject, docGrade)
              if (!q) continue
              emittedKeys.add(key)
              tail.push(q)
            }
            if (tail.length) {
              emittedCount += tail.length
              write('questions', { new: tail })
            }
          }
        } catch { /* 兜底失败也没事，正则已经救回了大部分 */ }

        write('done', { total: emittedCount, subject: docSubject, grade: docGrade })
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
