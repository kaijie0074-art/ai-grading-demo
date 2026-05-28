'use client'

import { useState, FormEvent, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { apiSend, errorMessage } from '@/lib/api-client'

function LoginInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const next = searchParams?.get('next') || '/teacher/workbench'

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(true) // 视觉项；cookie 默认 7 天
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const data = await apiSend<{ ok?: boolean; error?: string }>(
        '/api/auth/login',
        'POST',
        { username: username.trim(), password },
      )
      if (!data.ok) {
        setError(data.error || '登录失败')
        setLoading(false)
        return
      }
      // 防开放重定向：next 必须是站内路径
      const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/teacher/workbench'
      router.replace(safeNext)
    } catch (err) {
      setError(errorMessage(err, '网络错误'))
      setLoading(false)
    }
  }

  return (
    <div className="theme-teacher min-h-screen bg-gradient-to-br from-teacher-soft via-n-50 to-n-100 flex items-center justify-center px-4">
      <div className="w-full max-w-[400px]">
        {/* 顶部品牌 */}
        <div className="flex items-center gap-2 justify-center mb-8">
          <div className="w-9 h-9 rounded bg-teacher text-white flex items-center justify-center text-[16px] font-bold">
            砺
          </div>
          <span className="text-[16px] font-semibold text-n-900">砺学 · 教师端</span>
        </div>

        {/* 卡片 */}
        <div className="bg-white rounded-lg border border-n-200 shadow-overlay p-8">
          <h1 className="text-[18px] font-semibold text-n-900 mb-1">教师登录</h1>
          <p className="text-[13px] text-n-500 mb-6">输入账号和密码进入工作台</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">用户名</label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
                className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                placeholder="例如：admin"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">密码</label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="current-password"
                className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                placeholder="至少 8 位"
              />
            </div>

            <div className="flex items-center justify-between text-[12.5px]">
              <label className="inline-flex items-center gap-1.5 text-n-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={e => setRemember(e.target.checked)}
                  className="accent-teacher"
                />
                记住我（7 天）
              </label>
              <Link
                href="/teacher/forgot-password"
                className="text-teacher hover:underline"
              >
                忘记密码？
              </Link>
            </div>

            {error && (
              <div className="text-[12.5px] text-danger bg-danger-soft border border-danger/20 rounded px-3 py-2">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 bg-teacher hover:opacity-90 disabled:opacity-60 text-white rounded text-[13.5px] font-medium transition inline-flex items-center justify-center gap-2"
            >
              {loading && <Loader2 size={14} className="animate-spin" />}
              {loading ? '登录中…' : '登录'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-n-200 text-center text-[12.5px] text-n-500">
            还没有账号？
            <Link href="/teacher/register" className="text-teacher hover:underline ml-1">
              注册新账号
            </Link>
          </div>
        </div>

        <p className="mt-6 text-center text-[11.5px] text-n-400">
          © 砺学教培辅助系统 · 仅授权人员使用
        </p>
      </div>
    </div>
  )
}

export default function TeacherLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-n-400 text-[13px]">加载中…</div>}>
      <LoginInner />
    </Suspense>
  )
}
