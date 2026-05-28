'use client'

import { useState, FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { apiSend, errorMessage } from '@/lib/api-client'

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,30}$/

export default function TeacherRegisterPage() {
  const router = useRouter()

  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')

    const u = username.trim()
    if (!USERNAME_RE.test(u)) {
      setError('用户名 3-30 位，只允许字母、数字、_、-')
      return
    }
    if (password.length < 8) {
      setError('密码至少 8 位')
      return
    }
    if (password !== confirmPassword) {
      setError('两次输入的密码不一致')
      return
    }

    setLoading(true)
    try {
      const data = await apiSend<{ ok?: boolean; error?: string }>(
        '/api/auth/register',
        'POST',
        {
          username: u,
          display_name: displayName.trim() || undefined,
          email: email.trim() || undefined,
          password,
        },
      )
      if (!data.ok) {
        setError(data.error || '注册失败')
        setLoading(false)
        return
      }
      router.replace('/teacher/workbench')
    } catch (err) {
      setError(errorMessage(err, '网络错误'))
      setLoading(false)
    }
  }

  return (
    <div className="theme-teacher min-h-screen bg-gradient-to-br from-teacher-soft via-n-50 to-n-100 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-[400px]">
        <div className="flex items-center gap-2 justify-center mb-8">
          <div className="w-9 h-9 rounded bg-teacher text-white flex items-center justify-center text-[16px] font-bold">
            砺
          </div>
          <span className="text-[16px] font-semibold text-n-900">砺学 · 教师端</span>
        </div>

        <div className="bg-white rounded-lg border border-n-200 shadow-overlay p-8">
          <h1 className="text-[18px] font-semibold text-n-900 mb-1">注册新账号</h1>
          <p className="text-[13px] text-n-500 mb-6">填写信息创建你的教师账号</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">
                用户名 <span className="text-danger">*</span>
              </label>
              <input
                type="text"
                value={username}
                onChange={e => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
                className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                placeholder="3-30 位字母/数字/_/-"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">姓名（昵称，可选）</label>
              <input
                type="text"
                value={displayName}
                onChange={e => setDisplayName(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                placeholder="例如：王老师"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">邮箱（可选，用于找回密码）</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                autoComplete="email"
                className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                placeholder="name@example.com"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">
                密码 <span className="text-danger">*</span>
              </label>
              <input
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                autoComplete="new-password"
                className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
                placeholder="至少 8 位"
              />
            </div>
            <div>
              <label className="block text-[12.5px] text-n-700 mb-1.5">
                确认密码 <span className="text-danger">*</span>
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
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
              {loading ? '注册中…' : '注册'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-n-200 text-center text-[12.5px] text-n-500">
            已有账号？
            <Link href="/teacher/login" className="text-teacher hover:underline ml-1">
              直接登录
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
