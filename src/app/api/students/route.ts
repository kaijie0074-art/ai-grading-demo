import { NextResponse } from 'next/server'
import crypto from 'crypto'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

export async function GET(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const url = new URL(request.url)
    const classId = url.searchParams.get('class_id')
    // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
    const includeArchived = url.searchParams.get('include_archived') === '1'

    let query = `
      SELECT s.*, c.name as class_name
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE 1=1
    `
    const params: unknown[] = []

    if (!includeArchived) {
      query += ' AND s.archived = 0'
    }
    if (classId) {
      query += ' AND s.class_id = ?'
      params.push(parseInt(classId))
    }
    if (!scope.isAdmin) {
      query += ' AND s.owner_teacher_id = ?'
      params.push(scope.teacherId)
    }

    query += ' ORDER BY s.created_at DESC'

    const students = db.prepare(query).all(...params)
    return NextResponse.json(students)
  } catch (error: unknown) {
    return apiError(error, '获取学生列表错误', '获取失败')
  }
}

export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()

    if (!body.name) {
      return NextResponse.json({ error: '请填写学生姓名' }, { status: 400 })
    }

    const stmt = db.prepare(`
      INSERT INTO students (name, class_id, parent_view_code, parent_email, login_pin, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `)

    const viewCode = body.parent_view_code || String(crypto.randomInt(100000, 1000000))
    // item 9: 学生端 PIN 登录用的 4 位码
    const loginPin = String(crypto.randomInt(1000, 10000))
    // Feature ④: 邮箱字段；空字符串归一化为 null，避免空串触发 UNIQUE 之类的歧义
    const parentEmail = typeof body.parent_email === 'string' && body.parent_email.trim() ? body.parent_email.trim() : null

    const result = stmt.run(
      body.name,
      body.class_id || null,
      viewCode,
      parentEmail,
      loginPin,
      scope.teacherId
    )

    return NextResponse.json({ id: result.lastInsertRowid, message: '创建成功' })
  } catch (error: unknown) {
    return apiError(error, '创建学生错误', '创建失败')
  }
}
