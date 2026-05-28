import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { sendViaChannel } from '@/lib/notify'

interface StudentRow {
  id: number
  name: string
  class_id: number | null
  owner_teacher_id: number | null
  parent_email: string | null
}

// item 18: 教师主动给家长推送「正向时刻」
// POST { student_id, content } —— 写入家校留言（kind=positive_moment），并尽力邮件通知家长。
export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = (await request.json().catch(() => ({}))) as { student_id?: number; content?: string }
    const studentId = Number(body.student_id)
    const content = typeof body.content === 'string' ? body.content.trim() : ''
    if (!studentId || !content) {
      return NextResponse.json({ error: '请填写要发送的内容' }, { status: 400 })
    }

    const student = db
      .prepare('SELECT id, name, class_id, owner_teacher_id, parent_email FROM students WHERE id = ?')
      .get(studentId) as StudentRow | undefined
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
       VALUES (?, ?, ?, 'teacher', ?, ?, 'positive_moment')`,
    ).run(student.id, student.class_id, student.owner_teacher_id ?? scope.teacherId, teacherName, content)

    // 通过通知渠道抽象层发送（item 19）：邮件走 Resend，每次发送落 notification_deliveries 日志。
    // 失败不阻塞——家长在学习档案页也能看到。
    let emailed = false
    const parentEmail = student.parent_email?.trim()
    if (parentEmail) {
      const r = await sendViaChannel({
        channel: 'email',
        recipient: parentEmail,
        subject: `来自老师的好消息 🌟 ${student.name}`,
        heading: `${student.name}的一个好消息`,
        bodyLines: [content, `—— ${teacherName}`],
        signature: '砺学教培辅助系统',
        relatedType: 'student',
        relatedId: student.id,
      })
      emailed = r.ok
    }

    return NextResponse.json({
      ok: true,
      emailed,
      message: emailed ? '已发送，并已邮件通知家长' : '已发送，家长可在学习档案中看到',
    })
  } catch (error) {
    return apiError(error, '发送正向时刻错误', '发送失败')
  }
}
