import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { resolveParentStudent } from '@/lib/parent-auth'
import { createNotification } from '@/lib/notifications'

// item 17: 家长陪练回执
// POST { token | class_id+student_name+view_code, note? } —— 家长「陪练打卡」。
// 鉴权（Wave2-A2）：?token= / body.token 家长会话；兜底 class_id+student_name+view_code。
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      token?: string
      class_id?: number
      student_name?: string
      view_code?: string
      note?: string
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

    const student = db
      .prepare('SELECT owner_teacher_id FROM students WHERE id = ?')
      .get(r.student.id) as { owner_teacher_id: number | null } | undefined

    const note = typeof body.note === 'string' ? body.note.trim() : ''
    const content = note || '家长已陪孩子完成今天的练习 ✅'

    db.prepare(
      `INSERT INTO family_messages
         (student_id, class_id, owner_teacher_id, sender_role, sender_name, content, kind)
       VALUES (?, ?, ?, 'parent', ?, ?, 'practice_receipt')`,
    ).run(r.student.id, r.student.class_id, student?.owner_teacher_id ?? null, `${r.student.name}家长`, content)

    if (student?.owner_teacher_id) {
      createNotification({
        teacherId: student.owner_teacher_id,
        type: 'family',
        title: `${r.student.name} 家长提交了陪练回执`,
        body: content,
        link: `/students/${r.student.id}`,
        relatedType: 'student',
        relatedId: r.student.id,
      })
    }

    return NextResponse.json({ ok: true, message: '已记录，老师会看到你的陪练打卡' })
  } catch (error) {
    return apiError(error, '提交陪练回执错误', '提交失败')
  }
}
