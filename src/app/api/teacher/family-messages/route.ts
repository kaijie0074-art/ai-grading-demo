import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// item 20: 家校留言会话——教师侧
// GET ?student_id=：拉取留言时间线，并把家长消息标为已读
// POST { student_id, content }：教师发一条留言

interface StudentRow {
  id: number
  name: string
  class_id: number | null
  owner_teacher_id: number | null
}

function loadStudent(studentId: number) {
  return db
    .prepare('SELECT id, name, class_id, owner_teacher_id FROM students WHERE id = ?')
    .get(studentId) as StudentRow | undefined
}

export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope
  try {
    const studentId = Number(req.nextUrl.searchParams.get('student_id') || '')
    const student = loadStudent(studentId)
    if (!student || !isOwnedBy(student, scope)) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }
    const messages = db
      .prepare(
        `SELECT id, sender_role, sender_name, content, kind, created_at
         FROM family_messages WHERE student_id = ? ORDER BY id ASC`,
      )
      .all(studentId)
    // 教师查看 → 把家长发来的消息标为已读
    db.prepare(
      `UPDATE family_messages SET read_by_teacher_at = datetime('now','localtime')
       WHERE student_id = ? AND sender_role = 'parent' AND read_by_teacher_at IS NULL`,
    ).run(studentId)
    return NextResponse.json({ messages })
  } catch (error) {
    return apiError(error, '获取家校留言错误', '获取失败')
  }
}

export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope
  try {
    const body = (await req.json().catch(() => ({}))) as { student_id?: number; content?: string }
    const studentId = Number(body.student_id)
    const content = typeof body.content === 'string' ? body.content.trim() : ''
    if (!content) return NextResponse.json({ error: '请输入留言内容' }, { status: 400 })
    if (content.length > 1000) return NextResponse.json({ error: '留言过长' }, { status: 400 })

    const student = loadStudent(studentId)
    if (!student || !isOwnedBy(student, scope)) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }
    const teacher = db
      .prepare('SELECT display_name, username FROM teachers WHERE id = ?')
      .get(scope.teacherId) as { display_name: string | null; username: string | null } | undefined
    const teacherName = teacher?.display_name || teacher?.username || '老师'

    db.prepare(
      `INSERT INTO family_messages
         (student_id, class_id, owner_teacher_id, sender_role, sender_name, content, kind)
       VALUES (?, ?, ?, 'teacher', ?, ?, 'message')`,
    ).run(studentId, student.class_id, student.owner_teacher_id ?? scope.teacherId, teacherName, content)

    return NextResponse.json({ ok: true })
  } catch (error) {
    return apiError(error, '发送家校留言错误', '发送失败')
  }
}
