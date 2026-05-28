import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// POST: 从生成的同类题创建新的客观题作业
export async function POST(request: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()
    const { question_ids, title, class_id, subject, deadline, description } = body

    if (!question_ids || !Array.isArray(question_ids) || question_ids.length === 0) {
      return NextResponse.json({ error: '请至少选择一道题目' }, { status: 400 })
    }
    if (!title) {
      return NextResponse.json({ error: '请填写作业标题' }, { status: 400 })
    }
    if (!class_id) {
      return NextResponse.json({ error: '请选择班级' }, { status: 400 })
    }

    // 校验班级归属当前教师，避免把作业建到别人班级
    const cls = db.prepare('SELECT owner_teacher_id FROM classes WHERE id = ?').get(class_id) as { owner_teacher_id?: number | null } | undefined
    if (!cls || !isOwnedBy(cls, scope)) {
      return NextResponse.json({ error: '班级不存在' }, { status: 404 })
    }

    // 创建作业（默认 draft 状态），写入 owner_teacher_id 保证数据隔离
    const hwResult = db.prepare(`
      INSERT INTO objective_homeworks (title, class_id, subject, description, status, deadline, owner_teacher_id)
      VALUES (?, ?, ?, ?, 'draft', ?, ?)
    `).run(title, class_id, subject || '', description || '', deadline || null, scope.teacherId)

    const homeworkId = hwResult.lastInsertRowid

    // 将题目添加到作业
    const insertQStmt = db.prepare(`
      INSERT INTO objective_questions (homework_id, question_type, question_text, options, standard_answer, acceptable_answers, knowledge_point, explanation, score, order_index)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const updateStmt = db.prepare(`
      UPDATE generated_similar_questions SET status = 'added_to_homework', updated_at = datetime('now','localtime') WHERE id = ?
    `)

    let addedCount = 0
    const addMany = db.transaction((ids: number[]) => {
      for (let i = 0; i < ids.length; i++) {
        const qid = ids[i]
        const q = db.prepare(`
          SELECT g.*, ei.owner_teacher_id
          FROM generated_similar_questions g
          JOIN exam_imports ei ON ei.id = g.exam_import_id
          WHERE g.id = ?
        `).get(qid) as Record<string, unknown> | undefined
        // 跳过不存在或不归属当前教师的题目
        if (!q || !isOwnedBy(q as { owner_teacher_id?: number | null }, scope)) continue

        insertQStmt.run(
          homeworkId,
          q.question_type || 'choice',
          q.question_text || '',
          q.options || '[]',
          q.standard_answer || '',
          q.acceptable_answers || '',
          q.knowledge_point || '',
          q.explanation || '',
          5, // 默认分值
          i
        )

        updateStmt.run(qid)
        addedCount++
      }
    })

    addMany(question_ids)

    return NextResponse.json({
      id: homeworkId,
      message: `成功创建作业，包含 ${addedCount} 道题`,
      count: addedCount,
    })
  } catch (error: unknown) {
    return apiError(error, '创建作业错误', '创建失败')
  }
}
