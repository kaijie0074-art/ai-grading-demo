import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { buildReviewPackagePrompt } from '@/lib/prompts'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// 复用 owner 校验：answer -> submission -> homework
function checkAnswerOwner(answerId: string, scope: { teacherId: number; isAdmin: boolean }): boolean {
  const row = db.prepare(`
    SELECT oh.owner_teacher_id as hw_owner
    FROM objective_answers oa
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oa.id = ?
  `).get(answerId) as { hw_owner: number | null } | undefined
  if (!row) return false
  return isOwnedBy({ owner_teacher_id: row.hw_owner }, scope)
}

// GET: 获取已有复习包
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const { id } = params
  if (!checkAnswerOwner(id, scope)) {
    return NextResponse.json(null, { status: 404 })
  }
  const pkg = db.prepare(`
    SELECT * FROM objective_review_packages WHERE answer_id = ?
  `).get(id)

  if (!pkg) {
    return NextResponse.json(null, { status: 404 })
  }
  return NextResponse.json(pkg)
}

// POST: AI 生成复习包
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const { id } = params

  if (!checkAnswerOwner(id, scope)) {
    return NextResponse.json({ error: '答题记录不存在' }, { status: 404 })
  }

  const answer = db.prepare(`
    SELECT a.*, q.question_text
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    WHERE a.id = ?
  `).get(id) as Record<string, unknown> | undefined

  if (!answer) {
    return NextResponse.json({ error: '答题记录不存在' }, { status: 404 })
  }

  const prompt = buildReviewPackagePrompt(
    answer.question_text as string,
    answer.standard_answer as string,
    '',
    answer.student_answer as string
  )

  let result: Record<string, unknown>
  try {
    result = await callAIJson({
      prompt,
      system: '你是一位专业的教培机构老师，擅长生成错题复习包。请严格按照要求的 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.3,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }

  // 保存
  db.prepare(`
    INSERT OR REPLACE INTO objective_review_packages (answer_id, correction_task, same_type_questions, variant_questions, retest_question, teacher_usage_note)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    id,
    result.correction_task || '',
    JSON.stringify(result.same_type_questions || []),
    JSON.stringify(result.variant_questions || []),
    JSON.stringify(result.retest_question || {}),
    result.teacher_usage_note || ''
  )

  const saved = db.prepare('SELECT * FROM objective_review_packages WHERE answer_id = ?').get(id)
  return NextResponse.json(saved)
}
