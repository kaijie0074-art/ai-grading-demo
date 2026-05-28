import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { createPasswordResetToken, isValidEmail } from '@/lib/auth'
import { sendPasswordResetEmail } from '@/lib/mail'
import { logger } from '@/lib/logger'
import { rateLimit, clientIp } from '@/lib/rate-limit'

/**
 * POST /api/auth/forgot-password
 * Body: { email }
 *
 * 安全策略：
 * - 永远返回 { ok: true }，不暴露邮箱是否存在
 * - 如果 RESEND_API_KEY 未配置：dev 模式 console.log 出 reset 链接，prod 模式静默
 */

/**
 * 解析应用对外访问地址：优先用环境变量（生产环境走反代时指定规范域名），
 * 否则回退到本次请求自身的 host/proto——保证重置链接永远指向用户实际访问的地址，
 * 不会再硬编码成 localhost:3000。
 */
function resolveAppUrl(request: Request): string {
  if (process.env.APP_URL) return process.env.APP_URL
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL
  const h = request.headers
  const host = h.get('x-forwarded-host') || h.get('host')
  if (host) {
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1')
    const proto = h.get('x-forwarded-proto') || (isLocal ? 'http' : 'https')
    return `${proto}://${host}`
  }
  return new URL(request.url).origin
}

export async function POST(request: Request) {
  try {
    // 限流：同一 IP 每小时最多 5 次找回密码请求，防邮件轰炸 / 账号探测
    const rl = rateLimit(`forgot-pwd:${clientIp(request)}`, 5, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json(
        { error: '操作过于频繁，请稍后再试' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
      )
    }

    const body = await request.json().catch(() => ({}))
    const email = typeof body.email === 'string' ? body.email.trim() : ''

    if (!isValidEmail(email)) {
      // 同样返回 ok，避免暴露
      return NextResponse.json({ ok: true })
    }

    const row = db.prepare(`SELECT id, username, email, status FROM teachers WHERE email = ?`)
      .get(email) as { id: number; username: string; email: string | null; status: string } | undefined

    if (!row || row.status !== 'active') {
      return NextResponse.json({ ok: true })
    }

    const token = createPasswordResetToken(row.id)
    const appUrl = resolveAppUrl(request)
    const resetLink = `${appUrl}/teacher/reset-password?token=${encodeURIComponent(token)}`

    if (!process.env.RESEND_API_KEY) {
      if (process.env.NODE_ENV !== 'production') {
        logger.info(`[auth] 密码重置链接 for ${row.username} <${email}>:`, resetLink)
      }
      return NextResponse.json({ ok: true })
    }

    // 尝试发送；失败也返回 ok，不暴露
    await sendPasswordResetEmail({
      to: email,
      resetLink,
      username: row.username,
    }).catch(() => null)

    return NextResponse.json({ ok: true })
  } catch {
    // 任何异常都返回 ok，避免账号探测
    return NextResponse.json({ ok: true })
  }
}
