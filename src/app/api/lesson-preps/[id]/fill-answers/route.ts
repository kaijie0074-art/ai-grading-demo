import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { enforceDemoAILimit } from '@/lib/demo-rate-limit'
import { sanitizeItem, type LessonPrepItem } from '@/lib/lesson-prep'
import { buildAnswerOnlyPrompt } from '@/lib/prompts'
import { callAIText } from '@/lib/ai'
import { sanitizeFormulaPlaceholders } from '@/lib/sanitize-formula'
import { mapLimit } from '@/lib/concurrency'
import { friendlyAIError } from '@/lib/ai-error'
import { logger } from '@/lib/logger'

interface DBRow {
  id: number
  items_json: string
  owner_teacher_id: number | null
}

// gpt-5.5 单题补答案；mapLimit 4 并发，typical 5-30s
export const maxDuration = 300

const FALLBACK_CONCURRENCY = 4

/**
 * POST /api/lesson-preps/[id]/fill-answers
 * body: { item_index?: number, only_missing?: boolean }
 *
 * 用 gpt-5.5 给现有备课里空答案的题补 standard_answer。
 * - item_index 指定：只补这一道题（即使 standard_answer 已有也覆盖，相当于"重新识别"）
 * - item_index 不传 + only_missing=true（默认）：扫全部，只补 standard_answer 为空的
 *
 * 与 lesson-prep/parse 的 SSE 内 fallback 不同：那个只对"新上传"生效；
 * 此 API 对**现有 lesson_prep** 也能跑——教师在 UI 看到答案空就点"🤖 AI 补"。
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

  let items: LessonPrepItem[] = []
  try { items = JSON.parse(row.items_json) } catch { /* ignore */ }

  const body = await req.json().catch(() => ({})) as { item_index?: number; only_missing?: boolean }
  const singleIdx = typeof body.item_index === 'number' ? body.item_index : null
  const onlyMissing = body.only_missing !== false

  // 收集需要补的 item index
  const targetIndices: number[] = []
  if (singleIdx !== null) {
    if (singleIdx < 0 || singleIdx >= items.length) {
      return NextResponse.json({ error: 'item_index 越界' }, { status: 400 })
    }
    targetIndices.push(singleIdx)
  } else {
    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      if (!it?.question_text) continue
      if (onlyMissing && it.standard_answer && it.standard_answer.trim()) continue
      targetIndices.push(i)
    }
  }

  if (targetIndices.length === 0) {
    return NextResponse.json({ message: '没有需要补答案的题', items, filled: 0 })
  }

  try {
    const hasGpt55 = !!process.env.OCR_OPENAI_BASE_URL && !!process.env.OCR_OPENAI_API_KEY
    const OpenAI = (await import('openai')).default
    const fbClient = hasGpt55 ? new OpenAI({
      baseURL: process.env.OCR_OPENAI_BASE_URL,
      apiKey: process.env.OCR_OPENAI_API_KEY,
      timeout: 60_000,
      maxRetries: 0,
    }) : null
    const fbModel = process.env.OCR_OPENAI_MODEL || 'gpt-5.5'

    const tryGpt55 = async (item: LessonPrepItem): Promise<string> => {
      if (!fbClient) return ''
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
          if (/503|429|无可用账号|rate limit|too many requests|limit/i.test(msg) && attempt < 2) {
            await new Promise(r => setTimeout(r, (attempt + 1) * 5000))
            continue
          }
          throw e
        }
      }
      return ''
    }

    const tryMimo = async (item: LessonPrepItem): Promise<string> => {
      try {
        const text = await callAIText({
          prompt: buildAnswerOnlyPrompt({ question_text: item.question_text, knowledge_point: item.knowledge_point }),
          system: '你是严谨的数学老师，只输出答案字符串。',
          maxTokens: 60,
          temperature: 0,
        })
        return text.trim().replace(/^["'`]+|["'`]+$/g, '').slice(0, 40)
      } catch { return '' }
    }

    const isValidAnswer = (s: string) => !!s && !/^(无法|不确定|未知|无答案|空|没有|不知道)/.test(s)

    let filled = 0, failed = 0
    await mapLimit(targetIndices, FALLBACK_CONCURRENCY, async (idx) => {
      const it = items[idx]
      let ans = ''
      try { ans = await tryGpt55(it) } catch (e) {
        logger.warn(`[fill-answers] item ${idx} gpt-5.5 失败: ${e instanceof Error ? e.message : String(e)}`)
      }
      if (!isValidAnswer(ans)) ans = await tryMimo(it)
      if (isValidAnswer(ans)) {
        items[idx] = sanitizeItem({ ...it, standard_answer: sanitizeFormulaPlaceholders(ans) }) || it
        filled++
      } else {
        failed++
      }
    })

    db.prepare(`UPDATE lesson_preps SET items_json = ?, updated_at = datetime('now','localtime') WHERE id = ?`)
      .run(JSON.stringify(items), row.id)

    logger.info(`[fill-answers] lesson_prep ${row.id}: 目标 ${targetIndices.length} 道，成功 ${filled}，失败 ${failed}`)

    return NextResponse.json({
      items,
      filled,
      failed,
      total: targetIndices.length,
      message: `成功补充 ${filled} 道题的答案${failed > 0 ? `，${failed} 道 AI 没识别出` : ''}`,
    })
  } catch (err) {
    logger.error('[fill-answers] error:', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
