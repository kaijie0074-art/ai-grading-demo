import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'

// GET: 列出所有客观题作业
export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
  const includeArchived = req.nextUrl.searchParams.get('include_archived') === '1'

  const where: string[] = []
  const params: unknown[] = []
  if (!includeArchived) where.push('h.archived = 0')
  if (!scope.isAdmin) {
    where.push('h.owner_teacher_id = ?')
    params.push(scope.teacherId)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const rows = db.prepare(`
    SELECT h.*, c.name AS class_name,
      (SELECT COUNT(DISTINCT s.student_name) FROM objective_submissions s WHERE s.homework_id = h.id) AS submission_count,
      (SELECT COUNT(*) FROM objective_questions q WHERE q.homework_id = h.id) AS question_count
    FROM objective_homeworks h
    LEFT JOIN classes c ON c.id = h.class_id
    ${whereSql}
    ORDER BY h.created_at DESC
  `).all(...params)
  return NextResponse.json(rows)
}

// POST: 创建客观题作业
export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const body = await req.json()
  const { title, class_id, subject, description, questions } = body

  // 必填：title + class_id；questions 可空——"仅文字通知"模式（教师发布事项给学生看，无需作答）
  if (!title || !class_id) {
    return NextResponse.json({ error: '缺少必填字段（作业名称 / 班级）' }, { status: 400 })
  }
  const qs: Record<string, unknown>[] = Array.isArray(questions) ? questions : []
  if (qs.length === 0 && !(description && String(description).trim())) {
    return NextResponse.json({ error: '仅文字通知作业必须填写"作业说明"内容' }, { status: 400 })
  }

  const insertHw = db.prepare(`
    INSERT INTO objective_homeworks (title, class_id, subject, description, owner_teacher_id)
    VALUES (?, ?, ?, ?, ?)
  `)
  const hwResult = insertHw.run(title, class_id, subject || '', description || '', scope.teacherId)
  const homeworkId = hwResult.lastInsertRowid

  if (qs.length > 0) {
    const insertQ = db.prepare(`
      INSERT INTO objective_questions (homework_id, question_type, question_text, options, standard_answer, acceptable_answers, knowledge_point, explanation, score, order_index)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const insertMany = db.transaction((items: Record<string, unknown>[]) => {
      items.forEach((q, i) => {
        insertQ.run(
          homeworkId,
          q.question_type,
          q.question_text,
          q.question_type === 'choice' ? JSON.stringify(q.options || []) : '[]',
          q.standard_answer,
          q.question_type === 'blank' ? (q.acceptable_answers || '') : '',
          q.knowledge_point || '',
          q.explanation || '',
          q.score || 0,
          i
        )
      })
    })
    insertMany(qs)
  }

  return NextResponse.json({ id: homeworkId, message: '作业创建成功' })
}
