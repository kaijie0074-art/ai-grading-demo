import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * 教师端 middleware：
 * 1) 移动端 UA 拦截（保留原逻辑）：手机访问教师端 → 跳学生端 /s
 *    旁路：?desktop=1 或 desktop_bypass cookie
 * 2) 鉴权（Step 1）：未登录访问教师端 → 跳 /teacher/login?next=...
 *    已登录访问 /teacher/login 等 auth 页 → 跳 /teacher/workbench
 *
 * 注意：middleware 跑在 edge runtime，不能访问 better-sqlite3。
 * 这里只读 cookie 是否存在；cookie 过期了浏览器就不再发送，等价于"未登录"。
 * 精确的 DB 校验（账号禁用 / session 是否被注销）由 API 路由层做。
 */

const MOBILE_UA_RE = /Android|webOS|iPhone|iPod|iPad|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i
const SESSION_COOKIE = 'teacher_session'

// 教师端鉴权免登白名单（路径前缀完全匹配 / startsWith）
const AUTH_PUBLIC_PATHS = [
  '/teacher/login',
  '/teacher/register',
  '/teacher/forgot-password',
  '/teacher/reset-password',
]
// 已登录用户访问这些 path（精确匹配）→ 跳 workbench
const AUTH_PAGES_EXACT = new Set(AUTH_PUBLIC_PATHS)

function isAuthPublicPath(pathname: string): boolean {
  if (pathname.startsWith('/api/auth/')) return true
  for (const p of AUTH_PUBLIC_PATHS) {
    if (pathname === p || pathname.startsWith(p + '/')) return true
  }
  return false
}

export function middleware(req: NextRequest) {
  const url = req.nextUrl
  const pathname = url.pathname

  // ---------- 1) 移动端 UA 拦截（保留原逻辑） ----------
  const ua = req.headers.get('user-agent') || ''
  const isMobile = MOBILE_UA_RE.test(ua)

  // 用于后续 set cookie 的 response（仅 ?desktop=1 时需要）
  let bypassResponse: NextResponse | null = null

  if (isMobile) {
    if (url.searchParams.get('desktop') === '1') {
      bypassResponse = NextResponse.next()
      bypassResponse.cookies.set('desktop_bypass', '1', { maxAge: 86400, path: '/' })
      // 继续走鉴权
    } else if (req.cookies.get('desktop_bypass')?.value === '1') {
      // 桌面旁路，继续走鉴权
    } else {
      // 真实手机用户：跳学生端
      const redirect = new URL('/s', req.url)
      redirect.searchParams.set('teacherBlocked', '1')
      return NextResponse.redirect(redirect)
    }
  }

  // ---------- 2) 鉴权 ----------
  const hasSession = !!req.cookies.get(SESSION_COOKIE)?.value
  const isPublic = isAuthPublicPath(pathname)
  // edge runtime 也能读 process.env；NEXT_PUBLIC_ 前缀的或 build 时注入的都行
  const demoMode = process.env.DEMO_MODE === '1' || process.env.DEMO_MODE === 'true'

  // 已登录访问 auth 页 → 跳 workbench
  if (hasSession && AUTH_PAGES_EXACT.has(pathname)) {
    return NextResponse.redirect(new URL('/teacher/workbench', req.url))
  }

  // 未登录访问受保护教师端路径
  if (!hasSession && !isPublic) {
    // demo 模式：把访客直接送进自动登录路由，零注册
    if (demoMode) {
      const enterUrl = new URL('/api/demo/enter', req.url)
      enterUrl.searchParams.set('next', pathname + (url.search || ''))
      return NextResponse.redirect(enterUrl)
    }
    // 自用模式：照常跳登录页
    const loginUrl = new URL('/teacher/login', req.url)
    const nextPath = pathname + (url.search || '')
    loginUrl.searchParams.set('next', nextPath)
    return NextResponse.redirect(loginUrl)
  }

  return bypassResponse || NextResponse.next()
}

// matcher：覆盖所有教师端路径（含登录/注册/找回密码 等 auth 页）
// 注意：(teacher) 是 route group，URL 上不可见。实际 URL 前缀包括：
// /teacher、/dashboard、/classes、/students、/questions、/objective-homeworks、
// /parent-reports、/class-teaching-reports、/follow-up-tasks、/exam-imports、
// /settings、/search、/report-templates
export const config = {
  matcher: [
    '/teacher/:path*',
    '/dashboard/:path*',
    '/classes/:path*',
    '/students/:path*',
    '/questions/:path*',
    '/lesson-prep/:path*',
    '/objective-homeworks/:path*',
    '/answer-sheets/:path*',
    '/parent-reports/:path*',
    '/class-teaching-reports/:path*',
    '/follow-up-tasks/:path*',
    '/exam-imports/:path*',
    '/settings/:path*',
    '/search/:path*',
    '/report-templates/:path*',
  ],
}
