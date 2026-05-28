import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// PUT: 教师更新错因标签
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const answerId = Number(params.id)
  const body = await req.json()
  const { primaryErrorReason, secondaryErrorReason, explanation } = body as {
    primaryErrorReason?: string
    secondaryErrorReason?: string
    explanation?: string
  }

  if (!answerId) {
    return NextResponse.json({ error: '缺少答题记录ID' }, { status: 400 })
  }

  // 通过关联 homework owner 校验
  const ownerRow = db.prepare(`
    SELECT oh.owner_teacher_id as hw_owner
    FROM objective_answers oa
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oa.id = ?
  `).get(answerId) as { hw_owner: number | null } | undefined
  if (!ownerRow || !isOwnedBy({ owner_teacher_id: ownerRow.hw_owner }, scope)) {
    return NextResponse.json({ error: '未找到该答题记录' }, { status: 404 })
  }

  // 验证答题记录存在
  const answer = db.prepare('SELECT id FROM objective_answers WHERE id = ?').get(answerId)
  if (!answer) {
    return NextResponse.json({ error: '未找到该答题记录' }, { status: 404 })
  }

  // 验证错因标签是否合法
  const validErrorReasons = ['概念不清', '方法不会', '审题失误', '计算错误', '记忆不牢', '迁移失败', '粗心习惯', '表达不规范', '']
  if (primaryErrorReason && !validErrorReasons.includes(primaryErrorReason)) {
    return NextResponse.json({ error: '无效的错因标签' }, { status: 400 })
  }

  // 确保有错题分析记录
  const existing = db.prepare('SELECT id FROM wrong_question_analyses WHERE answer_id = ?').get(answerId) as { id: number } | undefined

  if (existing) {
    db.prepare(`
      UPDATE wrong_question_analyses
      SET teacher_confirmed_error_reason = ?,
          primary_error_reason = CASE WHEN ? != '' THEN ? ELSE primary_error_reason END,
          secondary_error_reason = CASE WHEN ? != '' THEN ? ELSE secondary_error_reason END,
          error_reason_explanation = CASE WHEN ? != '' THEN ? ELSE error_reason_explanation END,
          error_reason_source = 'teacher'
      WHERE answer_id = ?
    `).run(
      primaryErrorReason || '',
      primaryErrorReason || '', primaryErrorReason || '',
      secondaryErrorReason || '', secondaryErrorReason || '',
      explanation || '', explanation || '',
      answerId
    )
  } else {
    db.prepare(`
      INSERT INTO wrong_question_analyses
      (answer_id, primary_error_reason, secondary_error_reason, error_reason_explanation, error_reason_source, teacher_confirmed_error_reason)
      VALUES (?, ?, ?, ?, 'teacher', ?)
    `).run(
      answerId,
      primaryErrorReason || '',
      secondaryErrorReason || '',
      explanation || '',
      primaryErrorReason || ''
    )
  }

  const updated = db.prepare('SELECT * FROM wrong_question_analyses WHERE answer_id = ?').get(answerId)
  return NextResponse.json(updated)
}
