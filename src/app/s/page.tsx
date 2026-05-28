'use client'

import { useState, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Check, Loader2, ArrowRight, AlertCircle, User, KeyRound } from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import { useApi } from '@/hooks/useApi'
import { useToast } from '@/components/ui'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ClassItem { id: number; name: string; subject?: string; grade?: string }
interface RosterStudent { id: number; name: string }

export default function StudentPortalPage() {
  const router = useRouter()
  const toast = useToast()
  const searchParams = useSearchParams()
  const teacherBlocked = searchParams.get('teacherBlocked') === '1'

  const { data: classesResp, loading } = useApi<{ classes?: ClassItem[] } | ClassItem[]>('/api/classes')
  const classes: ClassItem[] = Array.isArray(classesResp)
    ? classesResp
    : classesResp?.classes || []

  // item 9: 上次已登录的学生——直接一键继续，不再重复选班级 / 输姓名
  const [remembered, setRemembered] = useState<{ name: string; classId: string } | null>(null)
  const [switching, setSwitching] = useState(false)

  const [classId, setClassId] = useState('')
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null)
  const [pin, setPin] = useState('')
  const [verifying, setVerifying] = useState(false)

  // 选定班级后拉该班名单（classId 为空则跳过）
  const { data: rosterResp, loading: rosterLoading } = useApi<{ students: RosterStudent[] }>(
    classId ? `/api/student/roster?classId=${classId}` : null,
  )
  const roster = rosterResp?.students || []

  useEffect(() => {
    const authed = localStorage.getItem('student_authed') === '1'
    const savedName = localStorage.getItem('student_name')
    const savedClass = localStorage.getItem('student_class_id')
    if (authed && savedName && savedClass) {
      setRemembered({ name: savedName, classId: savedClass })
    }
  }, [])

  // classes 加载完后，登录态下若未选班级则默认选第一个
  useEffect(() => {
    if (classes.length === 0 || remembered) return
    setClassId(prev => prev || String(classes[0].id))
  }, [classes, remembered])

  const continueAsRemembered = () => {
    if (!remembered) return
    router.push(`/s/dashboard?classId=${remembered.classId}&studentName=${encodeURIComponent(remembered.name)}`)
  }

  const pickClass = (id: string) => {
    setClassId(id)
    setSelectedStudentId(null)
    setPin('')
  }

  const handleVerify = async () => {
    if (!classId) { toast('请选择班级', 'error'); return }
    if (!selectedStudentId) { toast('请选择你的名字', 'error'); return }
    if (pin.length < 4) { toast('请输入 4 位登录 PIN', 'error'); return }
    setVerifying(true)
    try {
      const res = await apiSend<{ student: { id: number; name: string } }>(
        '/api/student/verify',
        'POST',
        { classId: Number(classId), studentId: selectedStudentId, pin },
      )
      localStorage.setItem('student_authed', '1')
      localStorage.setItem('student_id', String(res.student.id))
      localStorage.setItem('student_name', res.student.name)
      localStorage.setItem('student_class_id', classId)
      router.push(`/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(res.student.name)}`)
    } catch (err) {
      toast(errorMessage(err, '登录失败'), 'error')
    } finally {
      setVerifying(false)
    }
  }

  if (loading) {
    return (
      <MobileFrame>
        <div className="flex-1 flex items-center justify-center pt-32 text-n-400 text-[13px] inline-flex gap-2">
          <Loader2 size={16} className="animate-spin text-student" /> 加载中...
        </div>
      </MobileFrame>
    )
  }

  // ===== 已登录过：一键继续 =====
  if (remembered && !switching) {
    return (
      <MobileFrame>
        <div className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-3 pb-12 rounded-b-3xl">
          <div className="w-10 h-10 rounded-lg bg-white/15 text-white flex items-center justify-center text-[15px] font-bold mb-5">砺</div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight">
            欢迎回来，<br />{remembered.name} 👋
          </h1>
          <p className="mt-2 text-[13px] text-white/85">继续今天的学习</p>
        </div>
        <div className="px-4 pb-8 -mt-6">
          <div className="bg-white border border-n-200 rounded-2xl p-5 shadow-overlay space-y-3">
            <button
              onClick={continueAsRemembered}
              className="w-full h-12 rounded-xl bg-student text-white text-[15px] font-medium shadow-cta inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
            >
              继续以 {remembered.name} 学习 <ArrowRight size={16} />
            </button>
            <button
              onClick={() => setSwitching(true)}
              className="w-full h-11 rounded-xl border border-n-200 text-n-600 text-[13.5px] hover:bg-n-50 transition"
            >
              不是我，切换其他同学
            </button>
          </div>
          <p className="text-center text-[11px] text-n-400 mt-5">进入后可查看作业、提交答案、巩固错题</p>
        </div>
      </MobileFrame>
    )
  }

  // ===== 登录：选班级 → 选姓名 → 输 PIN =====
  return (
    <MobileFrame>
      {teacherBlocked ? (
        <div className="mx-4 mt-2 mb-1 px-3 py-2.5 bg-warning-soft border border-warning/30 rounded-lg text-[12.5px] text-warning inline-flex items-start gap-2">
          <AlertCircle size={14} className="shrink-0 mt-0.5" />
          <span>教师后台只能在电脑上访问。手机请用学生端学习 / 答题。</span>
        </div>
      ) : null}
      {/* Hero */}
      <div className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-3 pb-12 rounded-b-3xl">
        <div className="w-10 h-10 rounded-lg bg-white/15 text-white flex items-center justify-center text-[15px] font-bold mb-5">砺</div>
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight">
          同学好，<br />开始今天的学习吧 👋
        </h1>
        <p className="mt-2 text-[13px] text-white/85">选择班级和姓名，输入老师给你的 PIN</p>
      </div>

      <div className="px-4 pb-8 -mt-6">
        <div className="bg-white border border-n-200 rounded-2xl p-5 shadow-overlay space-y-5">
          {/* 班级选择 */}
          <div>
            <label className="block text-[11.5px] text-n-500 mb-2">① 选择班级</label>
            <div className="space-y-2">
              {classes.length === 0 ? (
                <div className="bg-n-50 border border-n-200 rounded-lg p-3 text-[12.5px] text-n-500 text-center">
                  暂无班级，请联系老师
                </div>
              ) : (
                classes.map(c => {
                  const checked = String(c.id) === classId
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => pickClass(String(c.id))}
                      className={`w-full text-left p-3.5 rounded-xl border flex items-center gap-3 transition ${
                        checked ? 'border-student bg-student-soft' : 'border-n-200 hover:border-n-300'
                      }`}
                    >
                      <span className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        checked ? 'border-student bg-student' : 'border-n-300'
                      }`}>
                        {checked ? <Check size={11} strokeWidth={3} className="text-white" /> : null}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14px] font-medium text-n-900">{c.name}</div>
                        {(c.subject || c.grade) ? (
                          <div className="text-[11.5px] text-n-500 mt-0.5">
                            {c.subject ? c.subject : null}{c.subject && c.grade ? ' · ' : ''}{c.grade ? c.grade : null}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* 姓名选择（从名单里点，不再手输） */}
          {classId ? (
            <div>
              <label className="block text-[11.5px] text-n-500 mb-2">② 找到你的名字</label>
              {rosterLoading ? (
                <div className="py-3 text-center text-n-400 text-[12.5px] flex items-center justify-center gap-1.5 w-full">
                  <Loader2 size={13} className="animate-spin" /> 加载名单...
                </div>
              ) : roster.length === 0 ? (
                <div className="bg-n-50 border border-n-200 rounded-lg p-3 text-[12.5px] text-n-500 text-center">
                  这个班级还没有学生，请联系老师
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {roster.map(s => {
                    const picked = s.id === selectedStudentId
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => { setSelectedStudentId(s.id); setPin('') }}
                        className={`inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border text-[13.5px] transition ${
                          picked
                            ? 'border-student bg-student text-white'
                            : 'border-n-200 text-n-700 hover:border-student'
                        }`}
                      >
                        <User size={13} /> {s.name}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : null}

          {/* PIN 输入 */}
          {selectedStudentId ? (
            <div>
              <label className="block text-[11.5px] text-n-500 mb-2">③ 输入 4 位登录 PIN</label>
              <div className="relative">
                <KeyRound size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-n-400" />
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={pin}
                  onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  onKeyDown={e => e.key === 'Enter' && handleVerify()}
                  placeholder="• • • •"
                  autoFocus
                  className="w-full h-12 pl-10 pr-4 rounded-xl border border-n-200 bg-white text-[18px] tracking-[0.3em] font-mono outline-none focus:border-student transition"
                />
              </div>
              <p className="text-[11px] text-n-400 mt-1.5">PIN 由老师提供，忘记了可以问老师。</p>
            </div>
          ) : null}

          <button
            onClick={handleVerify}
            disabled={verifying || !classId || !selectedStudentId || pin.length < 4}
            className="w-full h-12 rounded-xl bg-student text-white text-[15px] font-medium shadow-cta inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition disabled:opacity-40 disabled:shadow-none"
          >
            {verifying ? <Loader2 size={16} className="animate-spin" /> : null}
            进入学习中心 <ArrowRight size={16} />
          </button>
        </div>

        <p className="text-center text-[11px] text-n-400 mt-5">进入后可查看作业、提交答案、巩固错题</p>
      </div>
    </MobileFrame>
  )
}
