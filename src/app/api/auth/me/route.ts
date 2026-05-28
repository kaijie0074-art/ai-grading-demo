import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser, SESSION_COOKIE } from '@/lib/auth'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) {
    // 会话无效（已过期 / 被注销 / 账号已删）但浏览器仍带着 cookie：
    // 主动清掉该 cookie，否则 middleware 只看 cookie 是否存在，会把用户
    // 误判为"已登录"而从登录页弹回工作台，卡在"未登录"死页。
    const store = await cookies()
    if (store.get(SESSION_COOKIE)?.value) {
      store.set(SESSION_COOKIE, '', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 0,
      })
    }
    return NextResponse.json({ error: '未登录' }, { status: 401 })
  }
  return NextResponse.json({ ok: true, user })
}
