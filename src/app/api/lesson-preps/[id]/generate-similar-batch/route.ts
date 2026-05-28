import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { enforceDemoAILimit } from '@/lib/demo-rate-limit'
import { buildSimilarQuestionsPrompt } from '@/lib/prompts'
import { sanitizeItem, type LessonPrepItem, type SimilarQuestion } from '@/lib/lesson-prep'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { analyzeQuestionFragmentation } from '@/lib/question-quality'
import { mapLimit } from '@/lib/concurrency'
import { logger } from '@/lib/logger'

interface DBRow {
  id: number
  items_json: string
  owner_teacher_id: number | null
}

// AI 路由可能跑较久（mapLimit=3 跑 10 道重点题需要 ~30-60s）
export const maxDuration = 300

const DEFAULT_COUNT = 3
const MAX_COUNT = 5
const CONCURRENCY = 3

const FIGURE_REFERENCE_RE = /如图|图中|见图|根据图|如下图|如图所示|上图|下图|图\s*[1-9]|右图|左图/
const CONTRADICTION_RE = /原选项.{0,15}误|选项.{0,8}错|修正后应为|原选项设置|选项与计算.{0,8}不符|选项.{0,5}有误/
const stripLetterPrefix = (s: string) => s.replace(/^\s*[A-Da-d][.．、:：)）]\s*/, '')

/**
 * POST /api/lesson-preps/[id]/generate-similar-batch
 * body: { count?: number, only_missing?: boolean (default true) }
 *
 * 对当前备课里所有 is_key=true 的重点题，批量调 AI 生成同类题。
 * mapLimit 并发 3 跑，避免单道串行慢 + 全并发被 AI 限流。
 * only_missing=true（默认）跳过已生成同类题的，避免重复消耗 token。
 *
 * 返回：{ total, success, failed, items } —— items 是更新后的完整数组（前端 setState 替换）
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
    const body = await req.json().catch(() => ({})) as { count?: number; only_missing?: boolean }
    const count = Math.max(1, Math.min(MAX_COUNT, body.count || DEFAULT_COUNT))
    const onlyMissing = body.only_missing !== false  // 默认 true

    let items: LessonPrepItem[] = []
    try { items = JSON.parse(row.items_json) } catch { /* ignore */ }

    // 收集"待生成"的题目下标
    const targets = items
      .map((item, idx) => ({ item: sanitizeItem(item), idx }))
      .filter((t): t is { item: LessonPrepItem; idx: number } => t.item !== null && !!t.item.is_key)
      .filter(({ item }) => !onlyMissing || !item.similar_questions || item.similar_questions.length === 0)

    if (targets.length === 0) {
      return NextResponse.json({
        total: 0, success: 0, failed: 0, items,
        message: onlyMissing ? '所有重点题都已生成同类题（如需重新生成单道，请在题目卡片里点"重新生成"）' : '没有标记为重点的题目',
      })
    }

    let success = 0
    let failed = 0
    let skippedFragmented = 0

    await mapLimit(targets, CONCURRENCY, async ({ item, idx }) => {
      // 碎片化题直接跳过——AI 在残缺题面上必然瞎写
      const frag = analyzeQuestionFragmentation(item.question_text)
      if (frag.isFragmented) {
        skippedFragmented++
        logger.info(`[batch] 跳过碎片化 item ${idx}: placeholders=${frag.placeholders} readable=${frag.readableChineseChars}`)
        return
      }
      try {
        const prompt = buildSimilarQuestionsPrompt({
          question_text: item.question_text,
          knowledge_point: item.knowledge_point,
          standard_answer: item.standard_answer,
          difficulty: item.difficulty,
          teaching_focus: item.teaching_focus,
          common_mistakes: item.common_mistakes,
          count,
        })

        // 单次失败重试一次（与单题路由对齐）
        const callAI = () => callAIJson<{ questions?: Array<Record<string, unknown>> }>({
          prompt,
          system: '你是一位严谨的出题老师，只输出 JSON。',
          maxTokens: 4000,
          temperature: 0.4,
        })
        let parsed: { questions?: Array<Record<string, unknown>> }
        try { parsed = await callAI() } catch (e) {
          logger.warn(`[batch] item ${idx} 首次失败重试: ${e instanceof Error ? e.message : String(e)}`)
          parsed = await callAI()
        }

        const rawArr = Array.isArray(parsed.questions) ? parsed.questions : []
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
          if (FIGURE_REFERENCE_RE.test(q.question_text)) {
            logger.warn(`[batch] 剔除依赖图的题 (item ${idx}): ${q.question_text.slice(0, 60)}`)
            return false
          }
          // 剔除 AI 自己承认选项跟答案对不上的题（"原选项有误"等）
          if (q.explanation && CONTRADICTION_RE.test(q.explanation)) {
            logger.warn(`[batch] 剔除自相矛盾题 (item ${idx}): ${q.question_text.slice(0, 50)}`)
            return false
          }
          // 选择题：answer 必须在 options 范围内
          if (q.question_type === 'choice') {
            const ans = q.standard_answer.trim().toUpperCase()
            const letterIdx = ['A', 'B', 'C', 'D', 'E', 'F'].indexOf(ans)
            if (letterIdx < 0 || letterIdx >= q.options.length) {
              logger.warn(`[batch] 剔除越界 answer="${q.standard_answer}" (item ${idx}, options=${q.options.length})`)
              return false
            }
          }
          return true
        })

        if (similar.length === 0) {
          failed++
          logger.warn(`[batch] item ${idx} 生成 0 道有效同类题（可能原题强依赖图）`)
          return
        }

        items[idx] = { ...item, similar_questions: deepSanitizeFormula(similar) }
        success++
      } catch (e) {
        failed++
        logger.warn(`[batch] item ${idx} 异常: ${e instanceof Error ? e.message : String(e)}`)
      }
    })

    // 一次性写库（事务化更稳，但 sqlite 单进程下问题不大）
    db.prepare(`UPDATE lesson_preps SET items_json = ?, updated_at = datetime('now','localtime') WHERE id = ?`)
      .run(JSON.stringify(items), row.id)

    const message = skippedFragmented > 0
      ? `${success} 道生成成功${failed > 0 ? `，${failed} 道 AI 失败` : ''}；${skippedFragmented} 道因题面公式过多、AI 无法可靠生成被跳过（建议在题目卡片"编辑"补全题面）`
      : undefined
    return NextResponse.json({ total: targets.length, success, failed, skippedFragmented, items, message })
  } catch (err) {
    logger.error('批量生成同类题错误:', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
