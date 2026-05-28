import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { enforceDemoAILimit } from '@/lib/demo-rate-limit'
import { buildSimilarQuestionsPrompt } from '@/lib/prompts'
import { sanitizeItem, type LessonPrepItem, type SimilarQuestion } from '@/lib/lesson-prep'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { analyzeQuestionFragmentation, fragmentationErrorMessage } from '@/lib/question-quality'
import { logger } from '@/lib/logger'

interface DBRow {
  id: number
  items_json: string
  owner_teacher_id: number | null
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

const DEFAULT_COUNT = 3
const MAX_COUNT = 5

/**
 * POST /api/lesson-preps/[id]/generate-similar
 * body: { item_index: number, count?: number }
 *
 * 基于备课里 idx 这道重点题，调 AI 生成 N 道同类题（默认 3，上限 5）。
 * 结果幂等写入 items_json[idx].similar_questions（覆盖式，便于"重新生成"）。
 * 全程跟 deep-analysis 同款鉴权 + scope 校验 + 写库节奏。
 */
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
    const body = await req.json() as { item_index?: number; count?: number }
    const idx = typeof body.item_index === 'number' ? body.item_index : -1
    if (idx < 0) return NextResponse.json({ error: '缺少 item_index' }, { status: 400 })
    const count = Math.max(1, Math.min(MAX_COUNT, body.count || DEFAULT_COUNT))

    let items: LessonPrepItem[] = []
    try { items = JSON.parse(row.items_json) } catch { /* ignore */ }
    if (idx >= items.length) return NextResponse.json({ error: 'item_index 越界' }, { status: 400 })
    const item = sanitizeItem(items[idx])
    if (!item) return NextResponse.json({ error: '该题数据无效' }, { status: 400 })

    // 碎片化检测：AI 在残缺题面上必然出错（凭空引入变量、瞎假设几何关系）
    const frag = analyzeQuestionFragmentation(item.question_text)
    if (frag.isFragmented) {
      logger.info(`[generate-similar] 拒绝碎片化题: placeholders=${frag.placeholders} readable=${frag.readableChineseChars}`)
      return NextResponse.json({ error: fragmentationErrorMessage(frag) }, { status: 422 })
    }

    const prompt = buildSimilarQuestionsPrompt({
      question_text: item.question_text,
      knowledge_point: item.knowledge_point,
      standard_answer: item.standard_answer,
      difficulty: item.difficulty,
      teaching_focus: item.teaching_focus,
      common_mistakes: item.common_mistakes,
      count,
    })

    // AI 偶发输出非法 JSON（callAIJson 三层容错也救不回来）；外层再重试 1 次
    const callAI = () => callAIJson<{ questions?: Array<Record<string, unknown>> }>({
      prompt,
      system: '你是一位严谨的出题老师，只输出 JSON。',
      maxTokens: 4000,
      temperature: 0.4,
    })
    let parsed: { questions?: Array<Record<string, unknown>> }
    try {
      parsed = await callAI()
    } catch (err) {
      logger.warn(`[generate-similar] 首次 AI 调用失败，重试一次: ${err instanceof Error ? err.message : String(err)}`)
      parsed = await callAI()
    }

    const rawArr = Array.isArray(parsed.questions) ? parsed.questions : []
    const stripLetterPrefix = (s: string) => s.replace(/^\s*[A-Da-d][.．、:：)）]\s*/, '')
    // 依赖外部图形的题面（系统不画图、学生看不到），出现这些词就剔除——AI 多次违反 prompt 兜底。
    const FIGURE_REFERENCE_RE = /如图|图中|见图|根据图|如下图|如图所示|上图|下图|图\s*[1-9]|右图|左图/
    // AI 解析里出现"原选项有误"等自我矛盾用词——说明它选项和答案对不上还硬出，整道题剔除
    const CONTRADICTION_RE = /原选项.{0,15}误|选项.{0,8}错|修正后应为|原选项设置|选项与计算.{0,8}不符|选项.{0,5}有误|应为[（(]?[^（）()]{1,15}[）)]?。?选项/
    const similar: SimilarQuestion[] = rawArr.slice(0, count).map(q => {
      const qt = q.question_type
      const question_type: SimilarQuestion['question_type'] =
        qt === 'choice' || qt === 'blank' || qt === 'judge' ? qt : 'blank'
      return {
        question_text: typeof q.question_text === 'string' ? q.question_text.trim() : '',
        question_type,
        options: Array.isArray(q.options)
          ? (q.options as unknown[])
              .filter((x): x is string => typeof x === 'string')
              .map(stripLetterPrefix)
              .slice(0, 6)
          : [],
        standard_answer: typeof q.standard_answer === 'string' ? q.standard_answer.trim() : '',
        explanation: typeof q.explanation === 'string' ? q.explanation : undefined,
        difficulty: typeof q.difficulty === 'number' ? q.difficulty : item.difficulty,
      }
    }).filter(q => {
      if (!q.question_text || !q.standard_answer) return false
      // 剔除任何依赖外部图形的题（学生没法做）
      if (FIGURE_REFERENCE_RE.test(q.question_text)) {
        logger.warn(`[generate-similar] 剔除依赖图形的同类题: ${q.question_text.slice(0, 80)}`)
        return false
      }
      // 剔除 AI 自己承认选项跟答案对不上的题
      if (q.explanation && CONTRADICTION_RE.test(q.explanation)) {
        logger.warn(`[generate-similar] 剔除自相矛盾题（选项与答案对不上）: ${q.question_text.slice(0, 60)}`)
        return false
      }
      // 选择题：standard_answer 必须是 A/B/C/D 之一 + 该位置必须有 option
      if (q.question_type === 'choice') {
        const ans = q.standard_answer.trim().toUpperCase()
        const letterIdx = ['A', 'B', 'C', 'D', 'E', 'F'].indexOf(ans)
        if (letterIdx < 0 || letterIdx >= q.options.length) {
          logger.warn(`[generate-similar] 剔除选择题 answer="${q.standard_answer}" 不在 options(${q.options.length} 个) 范围内: ${q.question_text.slice(0, 60)}`)
          return false
        }
      }
      return true
    })

    if (similar.length === 0) {
      return NextResponse.json({ error: 'AI 没能生成有效的同类题（可能原题强依赖几何图），请重试或换一道题' }, { status: 500 })
    }

    // 与全局 sanitize 一致：AI 偶尔可能输出 [公式] 占位（虽然原题没有），统一清掉
    const cleanedSimilar = deepSanitizeFormula(similar)
    items[idx] = { ...item, similar_questions: cleanedSimilar }
    db.prepare(`UPDATE lesson_preps SET items_json = ?, updated_at = datetime('now','localtime') WHERE id = ?`).run(JSON.stringify(items), row.id)

    return NextResponse.json({ item: items[idx] })
  } catch (err) {
    logger.error('生成同类题错误:', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
