import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import db from '@/lib/db'
import bcrypt from 'bcryptjs'
import { SESSION_COOKIE, SESSION_TTL_DAYS, createSession } from '@/lib/auth'
import { isDemoMode, DEMO_TEACHER_USERNAME } from '@/lib/demo-mode'

// 禁用 Next 路由缓存：每次都进 handler（要 set cookie、要看 env、要重定向）
export const dynamic = 'force-dynamic'
export const revalidate = 0

/**
 * GET /api/demo/enter[?next=/path]
 *
 * 作品集演示版的入口：给访客种 demo_teacher cookie，零注册直接进系统。
 *
 * 行为：
 * 1. 非 DEMO_MODE → 404（自用版不暴露这条路径）
 * 2. demo_teacher 账号不存在 → 即时建一个（保底；正常应由 seed 脚本预建）
 * 3. 调用 createSession 拿 token，set cookie
 * 4. 重定向到 next（默认 /teacher/workbench）
 *
 * Note: 每个访客都会拿到独立的 session token，但共享同一个 teacher 账号下的数据。
 * 写操作会污染共享库，定时 cron 会把数据 reset 回种子状态。
 */

interface TeacherRow {
  id: number
  username: string
  status: string
  is_admin: number
}

export async function GET(request: Request) {
  if (!isDemoMode()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const url = new URL(request.url)
  const nextPath = url.searchParams.get('next') || '/teacher/workbench'
  // 防开放重定向：only allow same-origin path
  const safeNext = nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/teacher/workbench'

  let teacher = db.prepare(`
    SELECT id, username, status, is_admin FROM teachers WHERE username = ?
  `).get(DEMO_TEACHER_USERNAME) as TeacherRow | undefined

  if (!teacher) {
    // demo_teacher 不存在则即时建一个（密码随机不可登录，只能走这条 enter 链接进）
    const randomPwd = bcrypt.hashSync(`demo-${Date.now()}-${Math.random()}`, 10)
    const info = db.prepare(`
      INSERT INTO teachers (username, password_hash, display_name, status, is_admin)
      VALUES (?, ?, ?, 'active', 0)
    `).run(DEMO_TEACHER_USERNAME, randomPwd, '演示账号')
    teacher = {
      id: Number(info.lastInsertRowid),
      username: DEMO_TEACHER_USERNAME,
      status: 'active',
      is_admin: 0,
    }
  }

  if (teacher.status !== 'active') {
    return NextResponse.json({ error: '演示账号已禁用' }, { status: 403 })
  }

  const { token, expiresAt } = createSession(teacher.id, {
    userAgent: request.headers.get('user-agent') || undefined,
    ip: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined,
  })

  const store = await cookies()
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  })

  // 用 forwarded host 拼正确的对外 URL（Fly 转发到 0.0.0.0:3000，request.url 不对）
  const forwardedHost = request.headers.get('x-forwarded-host') || request.headers.get('host') || new URL(request.url).host
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https'
  return NextResponse.redirect(`${forwardedProto}://${forwardedHost}${safeNext}`)
}
