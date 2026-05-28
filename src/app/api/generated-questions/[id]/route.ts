import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/** 经 exam_imports 链查出生成题的归属教师；不存在返回 undefined */
function loadGeneratedQuestionOwner(id: number) {
  return db.prepare(`
    SELECT g.id, ei.owner_teacher_id
    FROM generated_similar_questions g
    JOIN exam_imports ei ON ei.id = g.exam_import_id
    WHERE g.id = ?
  `).get(id) as { id: number; owner_teacher_id?: number | null } | undefined
}

// PUT: 更新生成的同类题（教师编辑）
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const existing = loadGeneratedQuestionOwner(id)
    if (!existing || !isOwnedBy(existing, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    const body = await request.json()
    const {
      question_type,
      question_text,
      options,
      standard_answer,
      acceptable_answers,
      explanation,
      knowledge_point,
      difficulty,
      similarity_note,
    } = body

    const optionsStr = options !== undefined
      ? (typeof options === 'string' ? options : JSON.stringify(options))
      : undefined

    db.prepare(`
      UPDATE generated_similar_questions SET
        question_type = COALESCE(?, question_type),
        question_text = COALESCE(?, question_text),
        options = COALESCE(?, options),
        standard_answer = COALESCE(?, standard_answer),
        acceptable_answers = COALESCE(?, acceptable_answers),
        explanation = COALESCE(?, explanation),
        knowledge_point = COALESCE(?, knowledge_point),
        difficulty = COALESCE(?, difficulty),
        similarity_note = COALESCE(?, similarity_note),
        updated_at = datetime('now','localtime')
      WHERE id = ?
    `).run(
      question_type ?? null,
      question_text ?? null,
      optionsStr ?? null,
      standard_answer ?? null,
      acceptable_answers ?? null,
      explanation ?? null,
      knowledge_point ?? null,
      difficulty ?? null,
      similarity_note ?? null,
      id
    )

    return NextResponse.json({ message: '更新成功' })
  } catch (error: unknown) {
    return apiError(error, '更新生成题目错误', '更新失败')
  }
}

// DELETE: 删除生成的同类题
export async function DELETE(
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

    const existing = loadGeneratedQuestionOwner(id)
    if (!existing || !isOwnedBy(existing, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    db.prepare('DELETE FROM generated_similar_questions WHERE id = ?').run(id)
    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除生成题目错误', '删除失败')
  }
}
