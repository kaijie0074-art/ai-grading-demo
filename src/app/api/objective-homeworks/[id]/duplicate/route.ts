import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// POST: 复制作业（含所有题目）
export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const { id } = params

  const hw = db.prepare('SELECT * FROM objective_homeworks WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!hw || !isOwnedBy(hw as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }

  const questions = db.prepare('SELECT * FROM objective_questions WHERE homework_id = ? ORDER BY order_index').all(id) as Record<string, unknown>[]

  const insertHw = db.prepare(`
    INSERT INTO objective_homeworks (title, class_id, subject, description, status, owner_teacher_id)
    VALUES (?, ?, ?, ?, 'draft', ?)
  `)
  const hwResult = insertHw.run(
    `${hw.title}（副本）`,
    hw.class_id,
    hw.subject || '',
    hw.description || '',
    scope.teacherId
  )
  const newHwId = hwResult.lastInsertRowid

  if (questions.length > 0) {
    const insertQ = db.prepare(`
      INSERT INTO objective_questions (homework_id, question_type, question_text, options, standard_answer, acceptable_answers, knowledge_point, explanation, score, order_index)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    const insertMany = db.transaction((qs: Record<string, unknown>[]) => {
      qs.forEach((q, i) => {
        insertQ.run(
          newHwId,
          q.question_type,
          q.question_text,
          q.options,
          q.standard_answer,
          q.acceptable_answers || '',
          q.knowledge_point || '',
          q.explanation || '',
          q.score || 0,
          i
        )
      })
    })
    insertMany(questions)
  }

  return NextResponse.json({ id: newHwId, message: '作业复成功' })
}
