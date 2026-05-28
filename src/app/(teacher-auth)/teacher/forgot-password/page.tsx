'use client'

import { useState, FormEvent } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { apiSend } from '@/lib/api-client'

export default function TeacherForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setLoading(true)
    try {
      await apiSend('/api/auth/forgot-password', 'POST', { email: email.trim() })
    } catch {
      // 即使网络错误也展示一样的提示，避免账号探测
    } finally {
      setSubmitted(true)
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
          <h1 className="text-[18px] font-semibold text-n-900 mb-1">找回密码</h1>
          <p className="text-[13px] text-n-500 mb-6">输入注册邮箱，我们会发送重置链接</p>

          {submitted ? (
            <div className="space-y-4">
              <div className="text-[13px] text-n-700 bg-teacher-soft/40 border border-teacher/20 rounded px-3 py-3">
                如该邮箱已注册，重置链接已发出。请查收邮件。
              </div>
              <Link
                href="/teacher/login"
                className="block w-full h-10 bg-teacher hover:opacity-90 text-white rounded text-[13.5px] font-medium text-center leading-10"
              >
                返回登录
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[12.5px] text-n-700 mb-1.5">邮箱</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="email"
                  autoFocus
                  required
                  className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                  placeholder="name@example.com"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 bg-teacher hover:opacity-90 disabled:opacity-60 text-white rounded text-[13.5px] font-medium transition inline-flex items-center justify-center gap-2"
              >
                {loading && <Loader2 size={14} className="animate-spin" />}
                {loading ? '提交中…' : '发送重置链接'}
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
