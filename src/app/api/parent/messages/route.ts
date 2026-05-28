import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { resolveParentStudent } from '@/lib/parent-auth'
import { createNotification } from '@/lib/notifications'

// item 20: 家校留言会话——家长侧
// 鉴权（Wave2-A2）：?token= 家长会话；兜底 class_id/student_name/view_code。
// student_id 一律从 session/查看码反查得到，不信客户端传的身份字段。
// GET：拉取该学生的完整留言时间线（含陪练回执 / 正向时刻），并把老师消息标为已读
// POST { content }：家长发一条留言，通知老师

export async function GET(req: NextRequest) {
  try {
    const r = resolveParentStudent(req)
    if (!r.ok) {
      return NextResponse.json(
        { error: r.error },
        r.retryAfterSec
          ? { status: r.status, headers: { 'Retry-After': String(r.retryAfterSec) } }
          : { status: r.status },
      )
    }
    const messages = db
      .prepare(
        `SELECT id, sender_role, sender_name, content, kind, created_at
         FROM family_messages WHERE student_id = ? ORDER BY id ASC`,
      )
      .all(r.student.id)
    // 家长查看 → 把老师发来的消息标为已读
    db.prepare(
      `UPDATE family_messages SET read_by_parent_at = datetime('now','localtime')
       WHERE student_id = ? AND sender_role = 'teacher' AND read_by_parent_at IS NULL`,
    ).run(r.student.id)
    return NextResponse.json({ messages })
  } catch (error) {
    return apiError(error, '获取家校留言错误', '获取失败')
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      token?: string
      class_id?: number
      student_name?: string
      view_code?: string
      content?: string
    }
    const r = resolveParentStudent(req, { body })
    if (!r.ok) {
      return NextResponse.json(
        { error: r.error },
        r.retryAfterSec
          ? { status: r.status, headers: { 'Retry-After': String(r.retryAfterSec) } }
          : { status: r.status },
      )
    }
    const content = typeof body.content === 'string' ? body.content.trim() : ''
    if (!content) return NextResponse.json({ error: '请输入留言内容' }, { status: 400 })
    if (content.length > 1000) return NextResponse.json({ error: '留言过长' }, { status: 400 })

    const student = db
      .prepare('SELECT owner_teacher_id FROM students WHERE id = ?')
      .get(r.student.id) as { owner_teacher_id: number | null } | undefined

    db.prepare(
      `INSERT INTO family_messages
         (student_id, class_id, owner_teacher_id, sender_role, sender_name, content, kind)
       VALUES (?, ?, ?, 'parent', ?, ?, 'message')`,
    ).run(r.student.id, r.student.class_id, student?.owner_teacher_id ?? null, `${r.student.name}家长`, content)

    if (student?.owner_teacher_id) {
      createNotification({
        teacherId: student.owner_teacher_id,
        type: 'family',
        title: `${r.student.name} 家长发来留言`,
        body: content.length > 40 ? content.slice(0, 40) + '…' : content,
        link: `/students/${r.student.id}`,
        relatedType: 'student',
        relatedId: r.student.id,
      })
    }
    return NextResponse.json({ ok: true })
  } catch (error) {
    return apiError(error, '发送家校留言错误', '发送失败')
  }
}
