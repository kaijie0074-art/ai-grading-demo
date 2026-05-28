import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

export async function GET(request: Request) {
  try {
    // 学生端 /s 也会拉这个列表去做班级选择，所以不能要求 teacher session。
    // 有 session：教师视角，按 owner 过滤（admin 看全部）。
    // 无 session：公开访问，返回所有未归档班级（学生选班用）。
    const url = new URL(request.url)
    const includeArchived = url.searchParams.get('include_archived') === '1'
    const currentUser = await getCurrentUser()

    const where: string[] = []
    const params: unknown[] = []
    if (!includeArchived) where.push('c.archived = 0')
    if (currentUser && !currentUser.is_admin) {
      where.push('c.owner_teacher_id = ?')
      params.push(currentUser.id)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

    const classes = db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id) as student_count,
        (SELECT COUNT(*) FROM questions q WHERE q.class_id = c.id) as question_count
      FROM classes c
      ${whereSql}
      ORDER BY c.created_at DESC
    `).all(...params)
    return NextResponse.json(classes)
  } catch (error: unknown) {
    return apiError(error, '获取班级列表错误', '获取失败')
  }
}

export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()

    if (!body.name) {
      return NextResponse.json({ error: '请填写班级名称' }, { status: 400 })
    }

    const stmt = db.prepare(`
      INSERT INTO classes (name, subject, grade, description, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?)
    `)

    const result = stmt.run(
      body.name,
      body.subject || '',
      body.grade || '',
      body.description || '',
      scope.teacherId
    )

    return NextResponse.json({ id: result.lastInsertRowid, message: '创建成功' })
  } catch (error: unknown) {
    return apiError(error, '创建班级错误', '创建失败')
  }
}
