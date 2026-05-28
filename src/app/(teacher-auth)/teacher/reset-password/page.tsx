'use client'

import { useState, FormEvent, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { apiSend, errorMessage } from '@/lib/api-client'

function ResetInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams?.get('token') || ''

  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')

    if (newPassword.length < 8) {
      setError('密码至少 8 位')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }

    setLoading(true)
    try {
      const data = await apiSend<{ ok?: boolean; error?: string }>(
        '/api/auth/reset-password',
        'POST',
        { token, new_password: newPassword },
      )
      if (!data.ok) {
        setError(data.error || '重置失败，链接可能已失效')
        setLoading(false)
        return
      }
      setSuccess(true)
      setLoading(false)
      // 2 秒后自动跳登录
      setTimeout(() => router.replace('/teacher/login'), 2000)
    } catch (err) {
      setError(errorMessage(err, '网络错误'))
      setLoading(false)
    }
  }

  return (
    <div className="theme-teacher min-h-screen bg-gradient-to-br from-teacher-soft via-n-50 to-n-100 flex items-center justify-center px-4">
      <div className="w-full max-w-[400px]">
        <div className="flex items-center gap-2 justify-center mb-8">
          <div className="w-9 h-9 rounded bg-teacher text-white flex items-center justify-center text-[16px] font-bold">
            砺
          </div>
          <span className="text-[16px] font-semibold text-n-900">砺学 · 教师端</span>
        </div>

        <div className="bg-white rounded-lg border border-n-200 shadow-overlay p-8">
          <h1 className="text-[18px] font-semibold text-n-900 mb-1">重置密码</h1>
          <p className="text-[13px] text-n-500 mb-6">设置新的登录密码</p>

          {!token ? (
            <div className="space-y-4">
              <div className="text-[13px] text-danger bg-danger-soft border border-danger/20 rounded px-3 py-3">
                重置链接无效。请重新申请。
              </div>
              <Link
                href="/teacher/forgot-password"
                className="block w-full h-10 bg-teacher hover:opacity-90 text-white rounded text-[13.5px] font-medium text-center leading-10"
              >
                重新申请重置链接
              </Link>
            </div>
          ) : success ? (
            <div className="space-y-4">
              <div className="text-[13px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-3">
                密码已重置。即将跳转到登录页…
              </div>
              <Link
                href="/teacher/login"
                className="block w-full h-10 bg-teacher hover:opacity-90 text-white rounded text-[13.5px] font-medium text-center leading-10"
              >
                立即去登录
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[12.5px] text-n-700 mb-1.5">新密码</label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  autoComplete="new-password"
                  autoFocus
                  required
                  className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                  placeholder="至少 8 位"
                />
              </div>
              <div>
                <label className="block text-[12.5px] text-n-700 mb-1.5">确认密码</label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  required
                  className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                  placeholder="再输一次"
                />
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
                {loading ? '提交中…' : '设置新密码'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-n-200 text-center text-[12.5px] text-n-500">
            <Link href="/teacher/login" className="text-teacher hover:underline">
              返回登录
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

export default function TeacherResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center text-n-400 text-[13px]">加载中…</div>}>
      <ResetInner />
    </Suspense>
  )
}
