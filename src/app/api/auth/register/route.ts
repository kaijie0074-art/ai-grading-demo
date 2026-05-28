import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import db from '@/lib/db'
import {
  SESSION_COOKIE,
  SESSION_TTL_DAYS,
  createSession,
  hashPassword,
  isValidEmail,
  isValidPassword,
  isValidUsername,
  countAdmins,
} from '@/lib/auth'
import { rateLimit, clientIp } from '@/lib/rate-limit'

export async function POST(request: Request) {
  try {
    // 限流：同一 IP 每小时最多 5 次注册尝试
    const rl = rateLimit(`register:${clientIp(request)}`, 5, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: '操作过于频繁，请稍后再试' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
      )
    }

    const body = await request.json().catch(() => ({}))
    const username = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const email = typeof body.email === 'string' && body.email.trim() ? body.email.trim() : null
    const displayName = typeof body.display_name === 'string' && body.display_name.trim()
      ? body.display_name.trim() : null

    if (!isValidUsername(username)) {
      return NextResponse.json({ error: '用户名 3-30 位，只允许字母、数字、_、-' }, { status: 400 })
    }
    if (!isValidPassword(password)) {
      return NextResponse.json({ error: '密码至少 8 位' }, { status: 400 })
    }
    if (email && !isValidEmail(email)) {
      return NextResponse.json({ error: '邮箱格式不正确' }, { status: 400 })
    }

    // 仅当至少存在一个 admin 时才允许 self-register（防止空表注册成 admin）
    if (countAdmins() < 1) {
      return NextResponse.json(
        { error: '系统未初始化完成，暂不允许注册' },
        { status: 403 }
      )
    }

    const exists = db.prepare(`SELECT id FROM teachers WHERE username = ?`).get(username)
    if (exists) {
      return NextResponse.json({ error: '该用户名已被占用' }, { status: 409 })
    }

    const hash = await hashPassword(password)
    const result = db.prepare(`
      INSERT INTO teachers (username, password_hash, email, display_name, status, is_admin)
      VALUES (?, ?, ?, ?, 'active', 0)
    `).run(username, hash, email, displayName)
    const teacherId = Number(result.lastInsertRowid)

    const ua = request.headers.get('user-agent') || ''
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || request.headers.get('x-real-ip')
      || ''
    const { token, expiresAt } = createSession(teacherId, { userAgent: ua, ip })

    const store = await cookies()
    store.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires: expiresAt,
      maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
    })

    return NextResponse.json({
      ok: true,
      user: {
        id: teacherId,
        username,
        email,
        display_name: displayName,
        is_admin: false,
      },
    })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : '注册失败'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
