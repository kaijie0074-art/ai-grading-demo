'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Folder, AlertCircle, Loader2, Lock, ArrowLeft, Plus, ChevronRight, User } from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ClassItem { id: number; name: string }
// item 15: 一个家长可绑定多个孩子，每个孩子一条会话
// viewCode 一并缓存：仪表盘的 learning-archive 接口仍按查看码鉴权，切换孩子时需带上
interface ParentChild {
  token: string
  classId: string
  studentName: string
  viewCode: string
}

const CHILDREN_KEY = 'parent_children'

export default function ParentPortalPage() {
  const router = useRouter()
  const { data: classesResp, loading } = useApi<{ classes?: ClassItem[] } | ClassItem[]>('/api/classes')
  const classes: ClassItem[] = Array.isArray(classesResp)
    ? classesResp
    : classesResp?.classes || []

  const [children, setChildren] = useState<ParentChild[]>([])
  const [checking, setChecking] = useState(true)
  const [mode, setMode] = useState<'list' | 'verify'>('verify')

  // verify 表单
  const [classId, setClassId] = useState('')
  const [studentName, setStudentName] = useState('')
  const [code, setCode] = useState<string[]>(['', '', '', '', '', ''])
  const [error, setError] = useState('')
  const [verifying, setVerifying] = useState(false)

  // 进入时校验已绑定孩子的会话是否仍有效（30 天）
  useEffect(() => {
    let list: ParentChild[] = []
    try {
      const raw = localStorage.getItem(CHILDREN_KEY)
      const parsed = raw ? JSON.parse(raw) : []
      if (Array.isArray(parsed)) list = parsed
    } catch { /* 脏数据忽略 */ }
    if (list.length === 0) { setChecking(false); return }
    Promise.all(
      list.map(async c => {
        try {
          const res = await fetch(`/api/parent/session?token=${encodeURIComponent(c.token)}`)
          const d = await res.json()
          return d.valid ? c : null
        } catch {
          return c // 网络错误时保留，不误删
        }
      }),
    ).then(results => {
      const valid = results.filter((c): c is ParentChild => !!c)
      setChildren(valid)
      localStorage.setItem(CHILDREN_KEY, JSON.stringify(valid))
      setMode(valid.length > 0 ? 'list' : 'verify')
      setChecking(false)
    })
  }, [])

  useEffect(() => {
    if (classes.length === 0) return
    setClassId(prev => prev || String(classes[0].id))
  }, [classes])

  const className = (id: string) => classes.find(c => String(c.id) === id)?.name || '班级'

  const goDashboard = (cid: string, name: string, viewCode: string) => {
    localStorage.setItem('parent_class_id', cid)
    localStorage.setItem('parent_student_name', name)
    localStorage.setItem('parent_view_code', viewCode)
    router.push(`/p/dashboard?classId=${cid}&studentName=${encodeURIComponent(name)}`)
  }

  const updateDigit = (i: number, v: string) => {
    const digit = v.replace(/[^0-9]/g, '').slice(-1)
    setCode(prev => {
      const next = [...prev]
      next[i] = digit
      return next
    })
    if (digit && i < 5) {
      const el = document.getElementById(`pcode-${i + 1}`) as HTMLInputElement | null
      el?.focus()
    }
  }

  const handleVerify = async () => {
    const viewCode = code.join('')
    if (!classId) { setError('请选择班级'); return }
    if (!studentName.trim()) { setError('请输入学生姓名'); return }
    if (viewCode.length !== 6) { setError('请输入 6 位查看码'); return }

    setError('')
    setVerifying(true)
    try {
      const res = await apiSend<{ session_token: string }>('/api/parent/verify', 'POST', {
        class_id: Number(classId),
        student_name: studentName.trim(),
        view_code: viewCode,
      })
      const name = studentName.trim()
      // 加入 / 更新孩子列表（按 班级+姓名 去重）
      const child: ParentChild = { token: res.session_token, classId, studentName: name, viewCode }
      const next = [
        ...children.filter(c => !(c.classId === classId && c.studentName === name)),
        child,
      ]
      localStorage.setItem(CHILDREN_KEY, JSON.stringify(next))
      goDashboard(classId, name, viewCode)
    } catch (err) {
      setError(errorMessage(err, '验证失败'))
    } finally {
      setVerifying(false)
    }
  }

  const startAddChild = () => {
    setStudentName('')
    setCode(['', '', '', '', '', ''])
    setError('')
    setClassId(classes.length > 0 ? String(classes[0].id) : '')
    setMode('verify')
  }

  if (loading || checking) {
    return (
      <MobileFrame>
        <div className="flex-1 flex items-center justify-center pt-32 text-n-400 text-[13px] inline-flex gap-2">
          <Loader2 size={16} className="animate-spin text-parent" /> 加载中...
        </div>
      </MobileFrame>
    )
  }

  // ===== 我的孩子列表（免重复输码）=====
  if (mode === 'list') {
    return (
      <MobileFrame>
        <div className="px-6 pt-4 pb-6">
          <div className="w-10 h-10 rounded-lg bg-parent text-white flex items-center justify-center text-[15px] font-bold mb-5">砺</div>
          <h1 className="font-serif text-[26px] font-semibold text-n-900 leading-tight tracking-tight">我的孩子</h1>
          <p className="text-[13px] text-n-500 mt-2 leading-relaxed">点选孩子即可查看学习档案，无需重复输入查看码。</p>
        </div>
        <div className="px-4 pb-8 space-y-2.5">
          {children.map(c => (
            <button
              key={`${c.classId}-${c.studentName}`}
              onClick={() => goDashboard(c.classId, c.studentName, c.viewCode)}
              className="w-full bg-white border border-n-200 rounded-2xl p-4 flex items-center gap-3 hover:border-parent active:scale-[0.99] transition"
            >
              <div className="w-11 h-11 rounded-xl bg-parent-soft text-parent flex items-center justify-center shrink-0">
                <User size={20} />
              </div>
              <div className="flex-1 text-left min-w-0">
                <div className="text-[15px] font-medium text-n-900 truncate">{c.studentName}</div>
                <div className="text-[12px] text-n-500 mt-0.5">{className(c.classId)}</div>
              </div>
              <ChevronRight size={16} className="text-n-400 shrink-0" />
            </button>
          ))}
          <button
            onClick={startAddChild}
            className="w-full border border-dashed border-n-300 rounded-2xl p-4 flex items-center justify-center gap-1.5 text-[13.5px] text-n-500 hover:border-parent hover:text-parent transition"
          >
            <Plus size={15} /> 添加孩子
          </button>
        </div>
      </MobileFrame>
    )
  }

  // ===== 验证表单 =====
  return (
    <MobileFrame>
      {/* 顶部品牌 */}
      <div className="px-6 pt-4 pb-6">
        {children.length > 0 ? (
          <button
            onClick={() => setMode('list')}
            className="text-[12.5px] text-n-500 inline-flex items-center gap-1 mb-3"
          >
            <ArrowLeft size={13} /> 返回我的孩子
          </button>
        ) : null}
        <div className="w-10 h-10 rounded-lg bg-parent text-white flex items-center justify-center text-[15px] font-bold mb-5">砺</div>
        <h1 className="font-serif text-[26px] font-semibold text-n-900 leading-tight tracking-tight">
          {children.length > 0 ? '添加一个孩子' : '查看孩子的学习档案'}
        </h1>
        <p className="text-[13px] text-n-500 mt-2 leading-relaxed">
          请输入老师告知的<span className="text-parent font-medium">查看码</span>，验证后可看到孩子最新的学习数据与老师建议。
        </p>
      </div>

      <div className="px-4 pb-8">
        <div className="bg-white border border-n-200 rounded-2xl p-5 space-y-5">
          <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-n-700">
            <Lock size={12} className="text-parent" /> 身份验证
          </div>

          {/* 班级 */}
          <div>
            <label className="block text-[11.5px] text-n-500 mb-2">孩子所在班级</label>
            <div className="relative">
              <Folder size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-parent" />
              <select
                value={classId}
                onChange={e => setClassId(e.target.value)}
                className="w-full h-11 pl-9 pr-3 rounded-xl border border-n-200 bg-white text-[14px] outline-none focus:border-parent transition appearance-none"
              >
                <option value="">请选择班级</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>

          {/* 学生姓名 */}
          <div>
            <label className="block text-[11.5px] text-n-500 mb-2">孩子的姓名</label>
            <input
              type="text"
              value={studentName}
              onChange={e => setStudentName(e.target.value)}
              placeholder="请输入学生姓名"
              className="w-full h-11 px-4 rounded-xl border border-n-200 bg-white text-[14px] outline-none focus:border-parent transition"
            />
          </div>

          {/* 6 位查看码：分隔输入框 */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11.5px] text-n-500">6 位查看码</label>
              <button type="button" className="text-[11px] text-n-400 hover:text-n-600">没有查看码？</button>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {code.map((d, i) => (
                <input
                  key={i}
                  id={`pcode-${i}`}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={d}
                  onChange={e => updateDigit(i, e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Backspace' && !d && i > 0) {
                      const prev = document.getElementById(`pcode-${i - 1}`) as HTMLInputElement | null
                      prev?.focus()
                    }
                    if (e.key === 'Enter') handleVerify()
                  }}
                  className={`w-full h-12 text-center font-mono tabular text-[20px] font-semibold rounded-lg border outline-none transition ${
                    d ? 'border-parent bg-parent-soft text-parent-fg' : 'border-n-200 bg-white text-n-900 focus:border-parent'
                  }`}
                />
              ))}
            </div>
            <p className="text-[11px] text-n-400 mt-2">查看码由老师提供，请向班主任索取</p>
          </div>

          {error ? (
            <div className="rounded-lg bg-danger-soft border border-danger/20 px-3 py-2 text-[12.5px] text-danger inline-flex items-center gap-1.5">
              <AlertCircle size={13} /> {error}
            </div>
          ) : null}

          <button
            onClick={handleVerify}
            disabled={verifying}
            className="w-full h-12 rounded-xl bg-parent text-white text-[14.5px] font-medium hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-1.5 transition"
          >
            {verifying ? <Loader2 size={15} className="animate-spin" /> : null}
            {verifying ? '验证中...' : '查看学习档案'}
          </button>
        </div>

        <p className="text-center text-[11px] text-n-400 mt-5">验证一次后 30 天内免重复输码</p>
      </div>
    </MobileFrame>
  )
}
