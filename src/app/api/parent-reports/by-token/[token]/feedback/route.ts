import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { createNotification } from '@/lib/notifications'

// POST: 家长提交反馈留言
// Feature ③: body { feedback: string }，长度 1-500 字符
// 写入 parent_feedback + parent_feedback_at
// 注：本期不允许重复提交（前端在已留言状态下不再展示输入框）。后端 SQL 仍允许覆盖，便于未来放开。
export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  const { token } = params

  if (!token || token.length < 16) {
    return NextResponse.json({ error: '无效的链接' }, { status: 400 })
  }

  let body: { feedback?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  const raw = typeof body.feedback === 'string' ? body.feedback : ''
  const feedback = raw.trim()
  if (feedback.length < 1 || feedback.length > 500) {
    return NextResponse.json({ error: '留言长度需在 1-500 字之间' }, { status: 400 })
  }

  // 确认 token 存在
  const exists = db
    .prepare(`SELECT id, owner_teacher_id, student_name FROM parent_reports WHERE share_token = ?`)
    .get(token) as { id: number; owner_teacher_id: number | null; student_name: string } | undefined
  if (!exists) {
    return NextResponse.json({ error: '报告不存在或链接已失效' }, { status: 404 })
  }

  db.prepare(`
    UPDATE parent_reports
    SET parent_feedback = ?, parent_feedback_at = datetime('now', 'localtime')
    WHERE share_token = ?
  `).run(feedback, token)

  // item 2: 通知报告归属教师有家长留言
  try {
    if (exists.owner_teacher_id) {
      createNotification({
        teacherId: exists.owner_teacher_id,
        type: 'parent_feedback',
        title: `${exists.student_name} 家长的留言`,
        body: feedback.slice(0, 60),
        link: `/parent-reports/${exists.id}`,
        relatedType: 'parent_report',
        relatedId: exists.id,
      })
    }
  } catch {
    /* 通知为旁路 */
  }

  const row = db.prepare(`
    SELECT parent_feedback, parent_feedback_at FROM parent_reports WHERE share_token = ?
  `).get(token) as { parent_feedback: string; parent_feedback_at: string }

  return NextResponse.json({ ok: true, parent_feedback: row.parent_feedback, parent_feedback_at: row.parent_feedback_at })
}
