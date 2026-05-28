import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

export async function GET(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const url = new URL(request.url)
    const subject = url.searchParams.get('subject')
    const knowledgePoint = url.searchParams.get('knowledge_point')
    const difficulty = url.searchParams.get('difficulty')
    const status = url.searchParams.get('status')
    const classId = url.searchParams.get('class_id')
    // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
    const includeArchived = url.searchParams.get('include_archived') === '1'

    let query = 'SELECT q.*, c.name as class_name FROM questions q LEFT JOIN classes c ON q.class_id = c.id WHERE 1=1'
    const params: unknown[] = []

    if (!includeArchived) {
      query += ' AND q.archived = 0'
    }
    if (!scope.isAdmin) {
      query += ' AND q.owner_teacher_id = ?'
      params.push(scope.teacherId)
    }
    if (subject) {
      query += ' AND q.subject = ?'
      params.push(subject)
    }
    if (knowledgePoint) {
      query += ' AND q.knowledge_point LIKE ?'
      params.push(`%${knowledgePoint}%`)
    }
    if (difficulty) {
      query += ' AND q.difficulty = ?'
      params.push(parseInt(difficulty))
    }
    if (status) {
      query += ' AND q.status = ?'
      params.push(status)
    }
    if (classId === 'null') {
      query += ' AND q.class_id IS NULL'
    } else if (classId) {
      query += ' AND q.class_id = ?'
      params.push(parseInt(classId))
    }

    query += ' ORDER BY q.created_at DESC'

    const questions = db.prepare(query).all(...params)

    // Parse common_errors JSON for each question
    const parsed = (questions as Record<string, unknown>[]).map(q => ({
      ...q,
      common_errors: JSON.parse(q.common_errors as string),
    }))

    return NextResponse.json(parsed)
  } catch (error: unknown) {
    return apiError(error, '获取题库列表错误', '获取失败')
  }
}

export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()

    if (!body.question_text || !body.standard_answer || !body.grading_criteria) {
      return NextResponse.json({ error: '请填写题目、标准答案和评分标准' }, { status: 400 })
    }

    const stmt = db.prepare(`
      INSERT INTO questions (subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors, status, class_id, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    const result = stmt.run(
      body.subject || '',
      body.grade || '',
      body.knowledge_point || '',
      body.question_text,
      body.standard_answer,
      body.grading_criteria,
      body.difficulty || 3,
      JSON.stringify(body.common_errors || []),
      body.status || 'active',
      body.class_id || null,
      scope.teacherId
    )

    return NextResponse.json({ id: result.lastInsertRowid, message: '创建成功' })
  } catch (error: unknown) {
    return apiError(error, '创建题目错误', '创建失败')
  }
}
