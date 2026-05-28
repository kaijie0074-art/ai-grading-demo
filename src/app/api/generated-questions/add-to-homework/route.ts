import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// POST: 将生成的同类题添加到已有的草稿作业
export async function POST(request: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()
    const { question_ids, homework_id } = body

    if (!question_ids || !Array.isArray(question_ids) || question_ids.length === 0) {
      return NextResponse.json({ error: '请至少选择一道题目' }, { status: 400 })
    }
    if (!homework_id) {
      return NextResponse.json({ error: '请选择作业' }, { status: 400 })
    }

    // 检查作业是否存在、归属当前教师、且为草稿状态
    const homework = db.prepare('SELECT * FROM objective_homeworks WHERE id = ?').get(homework_id) as Record<string, unknown> | undefined
    if (!homework || !isOwnedBy(homework as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '作业不存在' }, { status: 404 })
    }
    if (homework.status !== 'draft') {
      return NextResponse.json({ error: '只能添加到草稿状态的作业' }, { status: 400 })
    }

    // 获取当前作业的最大 order_index
    const maxOrder = db.prepare('SELECT MAX(order_index) as max_order FROM objective_questions WHERE homework_id = ?')
      .get(homework_id) as { max_order: number | null }
    let nextOrder = (maxOrder.max_order ?? -1) + 1

    const insertQStmt = db.prepare(`
      INSERT INTO objective_questions (homework_id, question_type, question_text, options, standard_answer, acceptable_answers, knowledge_point, explanation, score, order_index)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const updateStmt = db.prepare(`
      UPDATE generated_similar_questions SET status = 'added_to_homework', updated_at = datetime('now','localtime') WHERE id = ?
    `)

    let addedCount = 0
    const addMany = db.transaction((ids: number[]) => {
      for (const qid of ids) {
        const q = db.prepare(`
          SELECT g.*, ei.owner_teacher_id
          FROM generated_similar_questions g
          JOIN exam_imports ei ON ei.id = g.exam_import_id
          WHERE g.id = ?
        `).get(qid) as Record<string, unknown> | undefined
        // 跳过不存在或不归属当前教师的题目，防止越权写入他人题目
        if (!q || !isOwnedBy(q as { owner_teacher_id?: number | null }, scope)) continue

        insertQStmt.run(
          homework_id,
          q.question_type || 'choice',
          q.question_text || '',
          q.options || '[]',
          q.standard_answer || '',
          q.acceptable_answers || '',
          q.knowledge_point || '',
          q.explanation || '',
          5, // 默认分值
          nextOrder++
        )

        updateStmt.run(qid)
        addedCount++
      }
    })

    addMany(question_ids)

    return NextResponse.json({
      message: `成功添加 ${addedCount} 道题到作业`,
      count: addedCount,
    })
  } catch (error: unknown) {
    return apiError(error, '添加到作业错误', '添加失败')
  }
}
