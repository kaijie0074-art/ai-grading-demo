import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// POST: 教师对家长留言回复
// Feature ③: body { reply: string }，长度 1-500 字符
// 写入 teacher_reply + teacher_reply_at
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const id = parseInt(params.id, 10)
  if (!id || Number.isNaN(id)) {
    return NextResponse.json({ error: '无效的报告 ID' }, { status: 400 })
  }

  let body: { reply?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  const raw = typeof body.reply === 'string' ? body.reply : ''
  const reply = raw.trim()
  if (reply.length < 1 || reply.length > 500) {
    return NextResponse.json({ error: '回复长度需在 1-500 字之间' }, { status: 400 })
  }

  const exists = db.prepare(`SELECT id, owner_teacher_id FROM parent_reports WHERE id = ?`).get(id) as { id: number; owner_teacher_id?: number | null } | undefined
  if (!exists || !isOwnedBy(exists, scope)) {
    return NextResponse.json({ error: '报告不存在' }, { status: 404 })
  }

  db.prepare(`
    UPDATE parent_reports
    SET teacher_reply = ?, teacher_reply_at = datetime('now', 'localtime')
    WHERE id = ?
  `).run(reply, id)

  const row = db.prepare(`
    SELECT teacher_reply, teacher_reply_at FROM parent_reports WHERE id = ?
  `).get(id) as { teacher_reply: string; teacher_reply_at: string }

  return NextResponse.json({ ok: true, teacher_reply: row.teacher_reply, teacher_reply_at: row.teacher_reply_at })
}
