import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { parseAIJson, callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { buildExamParsePrompt } from '@/lib/prompts'
import { inferEquationsForExam } from '@/lib/infer-equations'
import { sanitizeFormulaPlaceholders } from '@/lib/sanitize-formula'
import { logger } from '@/lib/logger'

/** 兜底：当整体 JSON 解析失败时，按对象级切片单独尝试解析每道题 */
function salvageQuestions(raw: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  // 匹配每个 { ... } 块，要求内部含 "orderIndex" 或 "questionText" 标识符
  const re = /\{[^{}]*"(?:orderIndex|questionText)"[^{}]*\}/g
  // 多层嵌套（如 options 嵌套对象）：先简单展开 2 层
  const flat = raw.replace(/[\n\r\t]+/g, ' ')
  let m: RegExpExecArray | null
  while ((m = re.exec(flat)) !== null) {
    try {
      const o = JSON.parse(m[0])
      if (o && typeof o === 'object') out.push(o)
    } catch { /* 单题失败跳过 */ }
  }
  return out
}

// POST: AI 解析试卷文本为结构化题目
//
// 流程（按顺序）：
//   1. 检查 raw_text 是否含 [公式N] 占位符。如果有，先调内部函数 inferEquationsForExam
//      做一次公式推断（替换 raw_text），无需用户手动点"AI 推断公式"按钮。
//   2. 重新读取最新的 raw_text 调 AI 解析题目。
//   3. 解析完毕后做图片占位符回填后处理：对每道题，扫描 sourceText 里出现的
//      [图片N] 占位符是否都保留在 questionText，如果遗漏则补回到 questionText 末尾。
//
// "AI 推断公式"按钮仍保留，作为可选的"先单独推断公式（不立即解析）"工具。
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const examImport = db.prepare('SELECT * FROM exam_imports WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!examImport || !isOwnedBy(examImport as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 })
    }

    const rawTextInitial = examImport.raw_text as string
    if (!rawTextInitial || rawTextInitial.trim().length === 0) {
      return NextResponse.json({ error: '没有可解析的文本内容' }, { status: 400 })
    }

    // 更新状态为 parsing
    db.prepare("UPDATE exam_imports SET status = 'parsing', updated_at = datetime('now','localtime') WHERE id = ?").run(id)

    // 步骤 1：如果 raw_text 还有 [公式N]，先做一次公式推断（顺序很重要：先公式再题目）
    if (rawTextInitial.includes('[公式')) {
      try {
        await inferEquationsForExam(id)
      } catch (inferError) {
        // 公式推断失败不阻塞主流程；记录到日志即可
        logger.warn('解析前的公式推断失败（不阻塞主流程）:', inferError)
      }
    }

    // 重新读取最新的 raw_text 和 images_html（可能被 inferEquationsForExam 改过）
    const fresh = db.prepare('SELECT raw_text, images_html, note, subject, grade FROM exam_imports WHERE id = ?').get(id) as Record<string, unknown>
    const rawText = (fresh.raw_text as string) || rawTextInitial
    const imagesHtml = (fresh.images_html as string) || ''
    const note = (fresh.note as string) || ''

    // 步骤 2：构建提示词并调用 AI
    const prompt = buildExamParsePrompt(
      rawText,
      (fresh.subject as string) || undefined,
      (fresh.grade as string) || undefined,
      note || undefined,
      imagesHtml || undefined
    )

    // 调一次结构化 AI，解析 JSON；整体解析失败时按对象切片救回单题
    const runStructuring = async (fullPrompt: string): Promise<Record<string, unknown>[]> => {
      const rawAI = await callAIText({
        prompt: fullPrompt,
        system: '你是一位专业的教培机构老师，擅长从试卷中提取题目。请严格按照要求的 JSON 格式输出。',
        maxTokens: 8000,
        temperature: 0.3,
        json: true,
      })
      try {
        return parseAIJson<{ questions: Record<string, unknown>[] }>(rawAI).questions || []
      } catch {
        const salvaged = salvageQuestions(rawAI)
        if (salvaged.length === 0) throw new Error('AI 返回的 JSON 无法解析，且无法救回任何题目')
        logger.warn(`[parse] JSON 解析失败，按对象切片救回 ${salvaged.length} 道题`)
        return salvaged
      }
    }

    // raw_text 里有没有真正的 [公式 占位符——决定下面要不要做「凭空造占位符」检测
    const rawHasFormula = rawText.includes('[公式')
    const fabricatedFormula = (q: Record<string, unknown>): boolean =>
      /\[公式/.test(`${q.questionText ?? ''}${q.sourceText ?? ''}${JSON.stringify(q.options ?? {})}`)

    let questions: Record<string, unknown>[] = []
    try {
      questions = await runStructuring(prompt)

      // 防护：raw_text 不含 [公式 占位符时，AI 输出里也绝不该有——
      // 若 AI 把真实数学内容（数字/坐标/字母）替换成了 [公式]，附纠正说明重试一次
      if (!rawHasFormula && questions.some(fabricatedFormula)) {
        logger.warn('[parse] AI 把真实内容替换成了 [公式] 占位符，附纠正说明重试一次')
        const retryPrompt =
          prompt +
          '\n\n# ⚠️ 上一次输出有严重错误，必须纠正\n' +
          '你刚才把原文里能正常阅读的数学内容错误地替换成了 [公式]。本文档不含任何 [公式] 占位符，' +
          '请重新解析，把所有数字 / 坐标 / 字母 / 符号原样照抄，输出里绝不允许出现"[公式]"。'
        const retry = await runStructuring(retryPrompt)
        if (retry.length > 0) {
          questions = retry
          if (retry.some(fabricatedFormula)) logger.warn('[parse] 重试后仍残留 [公式] 占位符')
        }
      }
    } catch (aiError) {
      logger.error('AI 解析错误:', aiError)
      const friendly = friendlyAIError(aiError)
      db.prepare("UPDATE exam_imports SET status = 'parse_failed', error_message = ?, updated_at = datetime('now','localtime') WHERE id = ?")
        .run(friendly, id)
      return NextResponse.json({ error: friendly }, { status: 500 })
    }

    if (questions.length === 0) {
      db.prepare("UPDATE exam_imports SET status = 'parse_failed', error_message = '未能从文档中识别出任何题目', updated_at = datetime('now','localtime') WHERE id = ?")
        .run(id)
      return NextResponse.json({ error: '未能从文档中识别出任何题目' }, { status: 400 })
    }

    // 步骤 3：后处理 — 回填 AI 可能丢掉的 [图片N] 占位符
    // AI 可能在 questionText 里把 [图片N] 删掉了，这里扫一遍 sourceText（原文片段）
    // 和最新的 rawText，把缺失的占位符补到 questionText 末尾。
    for (const q of questions) {
      const sourceText = (q.sourceText as string) || ''
      const questionText = (q.questionText as string) || ''
      const imgInSource: string[] = sourceText.match(/\[图片\d+\]/g) || []
      const imgInText: string[] = questionText.match(/\[图片\d+\]/g) || []
      const missing = imgInSource.filter((p: string) => !imgInText.includes(p))
      if (missing.length > 0) {
        // 去重，保留顺序
        const dedup: string[] = []
        for (const m of missing) {
          if (!dedup.includes(m)) dedup.push(m)
        }
        q.questionText = questionText.trimEnd() + (questionText.trim() ? '\n' : '') + dedup.join('')
      }
    }

    // 删除已有的导入题目（如果重新解析）
    db.prepare('DELETE FROM imported_questions WHERE exam_import_id = ?').run(id)

    // 保存解析出的题目
    const insertStmt = db.prepare(`
      INSERT INTO imported_questions (exam_import_id, order_index, question_type, question_text, options, standard_answer, explanation, knowledge_point, difficulty, source_text)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const insertMany = db.transaction((qs: Record<string, unknown>[]) => {
      for (const q of qs) {
        // 入库前 sanitize：AI 重试后仍残留的 `[公式]` / `[公式N]` 一律退化为 `___` 填空占位
        const optionsRaw = q.options || {}
        const optionsStr = typeof optionsRaw === 'string'
          ? sanitizeFormulaPlaceholders(optionsRaw)
          : sanitizeFormulaPlaceholders(JSON.stringify(optionsRaw))
        insertStmt.run(
          id,
          q.orderIndex || 0,
          q.questionType || 'unknown',
          sanitizeFormulaPlaceholders(String(q.questionText || '')),
          optionsStr,
          sanitizeFormulaPlaceholders(String(q.standardAnswer || '')),
          sanitizeFormulaPlaceholders(String(q.explanation || '')),
          sanitizeFormulaPlaceholders(String(q.knowledgePoint || '')),
          q.difficulty || 'medium',
          sanitizeFormulaPlaceholders(String(q.sourceText || '')),
        )
      }
    })

    insertMany(questions)

    // 更新状态为 parsed
    db.prepare("UPDATE exam_imports SET status = 'parsed', error_message = '', updated_at = datetime('now','localtime') WHERE id = ?")
      .run(id)

    return NextResponse.json({
      message: `成功解析 ${questions.length} 道题目`,
      count: questions.length,
    })
  } catch (error: unknown) {
    logger.error('试卷解析错误:', error)
    const friendly = friendlyAIError(error)
    // 尝试恢复状态
    try {
      const id = parseInt(params.id)
      if (!isNaN(id)) {
        db.prepare("UPDATE exam_imports SET status = 'parse_failed', error_message = ?, updated_at = datetime('now','localtime') WHERE id = ?")
          .run(friendly, id)
      }
    } catch { /* ignore */ }
    return NextResponse.json({ error: friendly }, { status: 500 })
  }
}
