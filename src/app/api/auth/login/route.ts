import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import db from '@/lib/db'
import {
  SESSION_COOKIE,
  SESSION_TTL_DAYS,
  createSession,
  verifyPassword,
  isValidUsername,
  isValidPassword,
} from '@/lib/auth'
import { rateLimit, rateLimitReset, clientIp } from '@/lib/rate-limit'

interface TeacherRow {
  id: number
  username: string
  password_hash: string
  email: string | null
  display_name: string | null
  status: string
  is_admin: number
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}))
    const username = typeof body.username === 'string' ? body.username.trim() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!isValidUsername(username) || !isValidPassword(password)) {
      return NextResponse.json({ error: '用户名或密码格式不正确' }, { status: 400 })
    }

    // 限流：同一 用户名+IP 15 分钟内最多 5 次尝试，防暴力破解
    const rlKey = `login:${username}:${clientIp(request)}`
    const rl = rateLimit(rlKey, 5, 15 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `尝试过于频繁，请 ${Math.ceil(rl.retryAfterSec / 60)} 分钟后再试` },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
      )
    }

    const row = db.prepare(`
      SELECT id, username, password_hash, email, display_name, status, is_admin
      FROM teachers WHERE username = ?
    `).get(username) as TeacherRow | undefined

    if (!row) {
      return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 })
    }
    if (row.status !== 'active') {
      return NextResponse.json({ error: '账号已被禁用' }, { status: 403 })
    }

    const ok = await verifyPassword(password, row.password_hash)
    if (!ok) {
      return NextResponse.json({ error: '用户名或密码错误' }, { status: 401 })
    }

    // 登录成功，清除该 用户名+IP 的失败计数
    rateLimitReset(rlKey)

    const ua = request.headers.get('user-agent') || ''
    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
      || request.headers.get('x-real-ip')
      || ''

    const { token, expiresAt } = createSession(row.id, { userAgent: ua, ip })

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
        id: row.id,
        username: row.username,
        email: row.email,
        display_name: row.display_name,
        is_admin: row.is_admin === 1,
      },
    })
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : '登录失败'
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
