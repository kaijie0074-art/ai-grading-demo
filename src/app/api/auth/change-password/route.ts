import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import db from '@/lib/db'
import {
  SESSION_COOKIE,
  getCurrentUser,
  hashPassword,
  verifyPassword,
  isValidPassword,
} from '@/lib/auth'

/**
 * POST /api/auth/change-password
 * Body: { old_password, new_password }
 *
 * 步骤：
 *  1. 鉴权（必须登录）
 *  2. 校验旧密码
 *  3. 写入新 bcrypt hash
 *  4. 清掉该 teacher 其他 session（保留当前 session），强制其他端重登
 */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser()
    if (!user) {
      return NextResponse.json({ error: '未登录' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const oldPassword = typeof body.old_password === 'string' ? body.old_password : ''
    const newPassword = typeof body.new_password === 'string' ? body.new_password : ''

    if (!oldPassword) {
      return NextResponse.json({ error: '请输入原密码' }, { status: 400 })
    }
    if (!isValidPassword(newPassword)) {
      return NextResponse.json({ error: '新密码至少 8 位' }, { status: 400 })
    }
    if (oldPassword === newPassword) {
      return NextResponse.json({ error: '新密码不能与原密码相同' }, { status: 400 })
    }

    const row = db.prepare(`
      SELECT id, password_hash FROM teachers WHERE id = ?
    `).get(user.id) as { id: number; password_hash: string } | undefined

    if (!row) {
      return NextResponse.json({ error: '账号不存在' }, { status: 404 })
    }

    const ok = await verifyPassword(oldPassword, row.password_hash)
    if (!ok) {
      return NextResponse.json({ error: '原密码错误' }, { status: 400 })
    }

    const newHash = await hashPassword(newPassword)
    db.prepare(`
      UPDATE teachers SET password_hash = ?, updated_at = datetime('now','localtime') WHERE id = ?
    `).run(newHash, user.id)

    // 清掉该用户的其他 session，但保留当前
    const store = await cookies()
    const currentToken = store.get(SESSION_COOKIE)?.value || ''
    if (currentToken) {
      db.prepare(`
        DELETE FROM teacher_sessions WHERE teacher_id = ? AND token != ?
      `).run(user.id, currentToken)
    } else {
      db.prepare(`DELETE FROM teacher_sessions WHERE teacher_id = ?`).run(user.id)
    }

    return NextResponse.json({ ok: true })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : '修改失败'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
