import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as Record<string, unknown> | undefined

    if (!question || !isOwnedBy(question as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    return NextResponse.json({
      ...question,
      common_errors: JSON.parse(question.common_errors as string),
    })
  } catch (error: unknown) {
    return apiError(error, '获取题目详情错误', '获取失败')
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const body = await request.json()

    const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!question || !isOwnedBy(question as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    db.prepare(`
      UPDATE questions SET
        subject = ?, grade = ?, knowledge_point = ?, question_text = ?,
        standard_answer = ?, grading_criteria = ?, difficulty = ?, common_errors = ?, status = ?, class_id = ?
      WHERE id = ?
    `).run(
      body.subject ?? question.subject,
      body.grade ?? question.grade,
      body.knowledge_point ?? question.knowledge_point,
      body.question_text ?? question.question_text,
      body.standard_answer ?? question.standard_answer,
      body.grading_criteria ?? question.grading_criteria,
      body.difficulty ?? question.difficulty,
      body.common_errors ? JSON.stringify(body.common_errors) : question.common_errors,
      body.status ?? question.status ?? 'active',
      body.class_id !== undefined ? body.class_id : question.class_id,
      id
    )

    return NextResponse.json({ message: '更新成功' })
  } catch (error: unknown) {
    return apiError(error, '更新题目错误', '更新失败')
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const question = db.prepare('SELECT owner_teacher_id FROM questions WHERE id = ?').get(id) as { owner_teacher_id?: number | null } | undefined
    if (!question || !isOwnedBy(question, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    const result = db.prepare('DELETE FROM questions WHERE id = ?').run(id)

    if (result.changes === 0) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除题目错误', '删除失败')
  }
}
