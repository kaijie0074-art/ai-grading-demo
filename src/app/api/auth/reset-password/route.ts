import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { consumePasswordResetToken, hashPassword, isValidPassword } from '@/lib/auth'

/**
 * POST /api/auth/reset-password
 * Body: { token, new_password }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const token = typeof body.token === 'string' ? body.token : ''
    const newPassword = typeof body.new_password === 'string' ? body.new_password : ''

    if (!token) {
      return NextResponse.json({ error: '重置链接无效' }, { status: 400 })
    }
    if (!isValidPassword(newPassword)) {
      return NextResponse.json({ error: '密码至少 8 位' }, { status: 400 })
    }

    const teacherId = consumePasswordResetToken(token)
    if (teacherId == null) {
      return NextResponse.json({ error: '重置链接已失效或已被使用' }, { status: 400 })
    }

    const hash = await hashPassword(newPassword)
    db.prepare(`
      UPDATE teachers SET password_hash = ?, updated_at = datetime('now','localtime') WHERE id = ?
    `).run(hash, teacherId)

    // 安全：重置后让该用户所有 session 失效
    db.prepare(`DELETE FROM teacher_sessions WHERE teacher_id = ?`).run(teacherId)

    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : '重置失败'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
