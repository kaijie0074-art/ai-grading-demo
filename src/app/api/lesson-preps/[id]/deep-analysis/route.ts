import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { enforceDemoAILimit } from '@/lib/demo-rate-limit'
import { buildDeepAnalysisPrompt } from '@/lib/prompts'
import { sanitizeItem, type LessonPrepItem } from '@/lib/lesson-prep'
import { callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { analyzeQuestionFragmentation, fragmentationErrorMessage } from '@/lib/question-quality'
import { reviewAnalysisConsistency } from '@/lib/analysis-review'
import { logger } from '@/lib/logger'

interface DBRow {
  id: number
  items_json: string
  owner_teacher_id: number | null
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const demoBlock = enforceDemoAILimit(req)
  if (demoBlock) return demoBlock

  const row = db.prepare(`SELECT id, items_json, owner_teacher_id FROM lesson_preps WHERE id = ?`).get(params.id) as DBRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '备课不存在' }, { status: 404 })
  }

  try {
    const body = await req.json() as { item_index?: number }
    const idx = typeof body.item_index === 'number' ? body.item_index : -1
    if (idx < 0) return NextResponse.json({ error: '缺少 item_index' }, { status: 400 })

    let items: LessonPrepItem[] = []
    try { items = JSON.parse(row.items_json) } catch { /* ignore */ }
    if (idx >= items.length) return NextResponse.json({ error: 'item_index 越界' }, { status: 400 })
    const item = sanitizeItem(items[idx])
    if (!item) return NextResponse.json({ error: '该题数据无效' }, { status: 400 })

    // 碎片化检测：题面占位符过多时拒绝调 AI（AI 在残缺信息上必然瞎写）
    const frag = analyzeQuestionFragmentation(item.question_text)
    if (frag.isFragmented) {
      logger.info(`[deep-analysis] 拒绝碎片化题: placeholders=${frag.placeholders} readable=${frag.readableChineseChars}`)
      return NextResponse.json({ error: fragmentationErrorMessage(frag) }, { status: 422 })
    }

    const prompt = buildDeepAnalysisPrompt({
      question_text: item.question_text,
      knowledge_point: item.knowledge_point,
      teaching_focus: item.teaching_focus,
      common_mistakes: item.common_mistakes,
      suggested_approach: item.suggested_approach,
      standard_answer: item.standard_answer,
    })
    const callGenerate = (extraInstr?: string) => callAIText({
      prompt: extraInstr ? `${prompt}\n\n${extraInstr}` : prompt,
      system: '你是一位资深教研老师，按要求输出纯文本备课材料。',
      maxTokens: 4000,
      temperature: 0.4,
    })

    // 第一遍生成
    let text = await callGenerate()

    // AI 自我审校：检测有没有引入题面没出现的变量 / 编造几何关系
    let review = await reviewAnalysisConsistency({
      questionText: item.question_text,
      analysisText: text,
      knowledgePoint: item.knowledge_point,
      standardAnswer: item.standard_answer,
    })
    logger.info(`[deep-analysis] review v1: ${review.verdict}${review.issues.length ? ' issues=' + review.issues.join('|').slice(0, 200) : ''}`)

    // major：编造严重 → 重写一次（带审校反馈）
    if (review.verdict === 'major') {
      const correction = `# ⚠️ 上一次输出有严重问题，必须纠正\n你刚才写的解析里有这些问题：\n${review.issues.map(s => '- ' + s).join('\n')}\n\n请重新生成，严格遵守：解析里只能用原题文字里出现过的变量和几何关系，绝对不能凭空假设。`
      text = await callGenerate(correction)
      review = await reviewAnalysisConsistency({
        questionText: item.question_text,
        analysisText: text,
        knowledgePoint: item.knowledge_point,
        standardAnswer: item.standard_answer,
      })
      logger.info(`[deep-analysis] review v2: ${review.verdict}${review.issues.length ? ' issues=' + review.issues.join('|').slice(0, 200) : ''}`)
      if (review.verdict === 'major') {
        // 二次仍然瞎写——拒绝写库
        return NextResponse.json({
          error: `AI 连续两次生成的解析都跟原题对不上（${review.issues.slice(0, 3).join('；')}）。请在题目卡片上点"编辑题面"补全关键信息后重试。`,
        }, { status: 422 })
      }
    }

    items[idx] = { ...item, deep_analysis: text }
    db.prepare(`UPDATE lesson_preps SET items_json = ?, updated_at = datetime('now','localtime') WHERE id = ?`).run(JSON.stringify(items), row.id)

    return NextResponse.json({ item: items[idx], review: { verdict: review.verdict, issues: review.issues } })
  } catch (err) {
    logger.error('深度解析错误:', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
