'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { ReactNode, useEffect, useRef, useState, FormEvent } from 'react'
import {
  LayoutDashboard,
  BarChart3,
  Users,
  GraduationCap,
  BookOpen,
  BookMarked,
  FileBadge2,
  FileText,
  Mail,
  Lightbulb,
  ClipboardList,
  Upload,
  Search,
  Settings,
  Settings2,
  LogOut,
  KeyRound,
  Loader2,
  Menu,
  X,
  type LucideIcon,
} from 'lucide-react'
import NotificationBell from './NotificationBell'

interface NavItem {
  href: string
  label: string
  icon: LucideIcon
  match?: string[]
}

const NAV: NavItem[] = [
  { href: '/teacher/workbench', label: '工作台', icon: LayoutDashboard, match: ['/teacher/workbench'] },
  { href: '/dashboard', label: '数据看板', icon: BarChart3, match: ['/dashboard'] },
  { href: '/classes', label: '班级', icon: Users, match: ['/classes'] },
  { href: '/students', label: '学生', icon: GraduationCap, match: ['/students'] },
  { href: '/questions', label: '题库', icon: BookOpen, match: ['/questions'] },
  { href: '/lesson-prep', label: '备课', icon: BookMarked, match: ['/lesson-prep'] },
  { href: '/objective-homeworks', label: '客观题作业', icon: ClipboardList, match: ['/objective-homeworks'] },
  { href: '/answer-sheets', label: '答题卡', icon: FileBadge2, match: ['/answer-sheets'] },
  { href: '/parent-reports', label: '家长周报', icon: Mail, match: ['/parent-reports'] },
  { href: '/class-teaching-reports', label: '教学报告', icon: Lightbulb, match: ['/class-teaching-reports'] },
  { href: '/follow-up-tasks', label: '跟进任务', icon: FileText, match: ['/follow-up-tasks'] },
  { href: '/exam-imports', label: '试卷导入', icon: Upload, match: ['/exam-imports'] },
  { href: '/settings', label: '设置', icon: Settings, match: ['/settings'] },
]

interface TeacherUser {
  id: number
  username: string
  email: string | null
  display_name: string | null
  is_admin: boolean
}

interface TeacherShellProps {
  children: ReactNode
}

export default function TeacherShell({ children }: TeacherShellProps) {
  const pathname = usePathname() || ''
  const router = useRouter()
  const searchParams = useSearchParams()
  const [keyword, setKeyword] = useState('')
  const [user, setUser] = useState<TeacherUser | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [showPwdModal, setShowPwdModal] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const menuWrapRef = useRef<HTMLDivElement | null>(null)

  // 同步路由 ?q= 到输入框（进入 /search 时回显）
  useEffect(() => {
    if (pathname === '/search') {
      setKeyword(searchParams?.get('q') || '')
    }
  }, [pathname, searchParams])

  // 路由变化时关闭移动端侧边抽屉
  useEffect(() => { setSidebarOpen(false) }, [pathname])

  // 拉当前用户
  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/me')
      .then(r => {
        if (cancelled) return null
        if (r.status === 401) {
          // 会话已失效（cookie 已被 /api/auth/me 一并清除）：
          // 整页跳回登录页，让 middleware 重新判定，避免卡在"未登录"死页。
          window.location.href = '/teacher/login'
          return null
        }
        return r.ok ? r.json() : null
      })
      .then(d => {
        if (cancelled || !d) return
        if (d?.ok && d.user) setUser(d.user as TeacherUser)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  // 点击外部关闭菜单
  useEffect(() => {
    if (!menuOpen) return
    function onClick(e: MouseEvent) {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [menuOpen])

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const q = keyword.trim()
    if (!q) return
    router.push(`/search?q=${encodeURIComponent(q)}`)
  }

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      // ignore
    }
    window.location.href = '/teacher/login'
  }

  const displayName = user?.display_name || user?.username || '—'
  const initial = (user?.username || '?').slice(0, 1).toUpperCase()

  return (
    <div className="flex min-h-screen bg-n-50">
      {/* 移动端侧边栏遮罩 */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden
        />
      )}
      {/* 侧边栏：lg 以上常驻；以下为可滑出的抽屉 */}
      <aside
        className={`w-52 shrink-0 bg-white border-r border-n-200 flex flex-col fixed inset-y-0 left-0 z-40 transition-transform lg:static lg:z-auto lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 h-14 flex items-center gap-2 border-b border-n-200">
          <div className="w-7 h-7 rounded bg-teacher text-white flex items-center justify-center text-[13px] font-bold">砺</div>
          <span className="text-[14px] font-semibold text-n-900">砺学 · 教师端</span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="ml-auto lg:hidden w-7 h-7 inline-flex items-center justify-center rounded text-n-400 hover:bg-n-100"
            aria-label="关闭菜单"
          >
            <X size={16} />
          </button>
        </div>
        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
          {NAV.map(item => {
            const active = (item.match || []).some(m => pathname === m || pathname.startsWith(m + '/'))
            const Icon = item.icon
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 h-9 rounded text-[13px] transition ${
                  active
                    ? 'bg-teacher-soft text-teacher-fg font-medium'
                    : 'text-n-700 hover:bg-n-100'
                }`}
              >
                <Icon size={16} strokeWidth={1.75} />
                <span>{item.label}</span>
              </Link>
            )
          })}
        </nav>

        {/* 用户卡 */}
        {user && (
          <div className="border-t border-n-200 p-2 relative" ref={menuWrapRef}>
            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              className="w-full flex items-center gap-2 px-2 py-2 rounded hover:bg-n-50 transition text-left"
            >
              <div className="w-8 h-8 rounded-full bg-teacher-soft text-teacher-fg flex items-center justify-center text-[13px] font-semibold shrink-0">
                {initial}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[12.5px] font-medium text-n-900 truncate">{displayName}</div>
                <div className="text-[11px] text-n-500 truncate">
                  {user.username}
                  {user.is_admin && <span className="ml-1 px-1 rounded bg-teacher-soft text-teacher-fg text-[10px]">admin</span>}
                </div>
              </div>
              <Settings2 size={14} className="text-n-400 shrink-0" />
            </button>

            {menuOpen && (
              <div className="absolute left-2 right-2 bottom-[calc(100%-4px)] mb-1 bg-white border border-n-200 rounded shadow-overlay py-1 z-20">
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); setShowPwdModal(true) }}
                  className="w-full px-3 py-2 text-left text-[13px] text-n-700 hover:bg-n-50 flex items-center gap-2"
                >
                  <KeyRound size={13} />
                  修改密码
                </button>
                <button
                  type="button"
                  onClick={() => { setMenuOpen(false); handleLogout() }}
                  className="w-full px-3 py-2 text-left text-[13px] text-danger hover:bg-danger-soft/40 flex items-center gap-2"
                >
                  <LogOut size={13} />
                  退出登录
                </button>
              </div>
            )}
          </div>
        )}

        <div className="border-t border-n-200 p-3 text-[11.5px] text-n-400">
          v1.0 · 内部使用
        </div>
      </aside>

      {/* 主区 */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* 顶栏 */}
        <header className="h-14 bg-white border-b border-n-200 px-4 sm:px-6 flex items-center gap-3 sm:gap-4 sticky top-0 z-10">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden w-8 h-8 rounded hover:bg-n-100 flex items-center justify-center text-n-600 shrink-0"
            aria-label="打开菜单"
          >
            <Menu size={18} />
          </button>
          <form onSubmit={handleSearchSubmit} className="flex-1 max-w-md relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-n-400" />
            <input
              type="text"
              value={keyword}
              onChange={e => setKeyword(e.target.value)}
              placeholder="搜索学生、题目、班级（回车搜索）..."
              className="w-full pl-9 pr-3 h-8 bg-n-100 border border-transparent hover:border-n-200 focus:border-teacher focus:bg-white rounded text-[13px] outline-none transition"
            />
          </form>
          <NotificationBell />
        </header>

        {/* 内容 */}
        <main className="flex-1 min-w-0 p-6 max-w-[1400px] mx-auto w-full">
          {children}
        </main>
      </div>

      {/* 修改密码 modal */}
      {showPwdModal && (
        <ChangePasswordModal onClose={() => setShowPwdModal(false)} />
      )}
    </div>
  )
}

function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [okMsg, setOkMsg] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')
    setOkMsg('')

    if (!oldPwd) {
      setError('请输入原密码')
      return
    }
    if (newPwd.length < 8) {
      setError('新密码至少 8 位')
      return
    }
    if (newPwd !== confirmPwd) {
      setError('两次输入的新密码不一致')
      return
    }
    if (oldPwd === newPwd) {
      setError('新密码不能与原密码相同')
      return
    }

    setLoading(true)
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_password: oldPwd, new_password: newPwd }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) {
        setError(data.error || '修改失败')
        setLoading(false)
        return
      }
      setOkMsg('密码已修改')
      setLoading(false)
      setTimeout(onClose, 1200)
    } catch (err) {
      setError(err instanceof Error ? err.message : '网络错误')
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4">
      <div className="bg-white rounded-lg shadow-overlay w-full max-w-[400px] p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-[16px] font-semibold text-n-900">修改密码</h2>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded hover:bg-n-100 flex items-center justify-center text-n-500"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-[12.5px] text-n-700 mb-1.5">原密码</label>
            <input
              type="password"
              value={oldPwd}
              onChange={e => setOldPwd(e.target.value)}
              autoComplete="current-password"
              autoFocus
              className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
            />
          </div>
          <div>
            <label className="block text-[12.5px] text-n-700 mb-1.5">新密码</label>
            <input
              type="password"
              value={newPwd}
              onChange={e => setNewPwd(e.target.value)}
              autoComplete="new-password"
              className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
              placeholder="至少 8 位"
            />
          </div>
          <div>
            <label className="block text-[12.5px] text-n-700 mb-1.5">确认新密码</label>
            <input
              type="password"
              value={confirmPwd}
              onChange={e => setConfirmPwd(e.target.value)}
              autoComplete="new-password"
              className="w-full h-10 px-3 bg-white border border-n-300 focus:border-teacher rounded text-[13.5px] outline-none transition"
            />
          </div>

          {error && (
            <div className="text-[12.5px] text-danger bg-danger-soft border border-danger/20 rounded px-3 py-2">
              {error}
            </div>
          )}
          {okMsg && (
            <div className="text-[12.5px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-3 py-2">
              {okMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3 border border-n-300 text-n-700 rounded text-[13px] hover:bg-n-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={loading}
              className="h-9 px-3 bg-teacher text-white rounded text-[13px] hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1.5"
            >
              {loading && <Loader2 size={13} className="animate-spin" />}
              {loading ? '提交中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
