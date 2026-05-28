import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/** 经 exam_imports 链查出导入题目的归属教师；不存在返回 undefined */
function loadImportedQuestionOwner(id: number) {
  return db.prepare(`
    SELECT iq.id, ei.owner_teacher_id
    FROM imported_questions iq
    JOIN exam_imports ei ON ei.id = iq.exam_import_id
    WHERE iq.id = ?
  `).get(id) as { id: number; owner_teacher_id?: number | null } | undefined
}

// PUT: 更新导入的题目（教师编辑）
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

    const existing = loadImportedQuestionOwner(id)
    if (!existing || !isOwnedBy(existing, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    const body = await request.json()
    const {
      question_type,
      question_text,
      options,
      standard_answer,
      explanation,
      knowledge_point,
      difficulty,
    } = body

    const optionsStr = options !== undefined
      ? (typeof options === 'string' ? options : JSON.stringify(options))
      : undefined

    db.prepare(`
      UPDATE imported_questions SET
        question_type = COALESCE(?, question_type),
        question_text = COALESCE(?, question_text),
        options = COALESCE(?, options),
        standard_answer = COALESCE(?, standard_answer),
        explanation = COALESCE(?, explanation),
        knowledge_point = COALESCE(?, knowledge_point),
        difficulty = COALESCE(?, difficulty),
        teacher_edited = 1,
        updated_at = datetime('now','localtime')
      WHERE id = ?
    `).run(
      question_type ?? null,
      question_text ?? null,
      optionsStr ?? null,
      standard_answer ?? null,
      explanation ?? null,
      knowledge_point ?? null,
      difficulty ?? null,
      id
    )

    return NextResponse.json({ message: '更新成功' })
  } catch (error: unknown) {
    return apiError(error, '更新导入题目错误', '更新失败')
  }
}

// DELETE: 删除导入的题目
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

    const existing = loadImportedQuestionOwner(id)
    if (!existing || !isOwnedBy(existing, scope)) {
      return NextResponse.json({ error: '题目不存在' }, { status: 404 })
    }

    // 先删除关联的生成题
    db.prepare('DELETE FROM generated_similar_questions WHERE source_imported_question_id = ?').run(id)
    db.prepare('DELETE FROM imported_questions WHERE id = ?').run(id)

    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除导入题目错误', '删除失败')
  }
}
