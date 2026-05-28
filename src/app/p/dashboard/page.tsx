'use client'

import { useState, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import {
  ArrowRight, BookOpen, Heart, ExternalLink, Loader2, ChevronRight,
  AlertCircle, FileText, Sparkles, Home, CheckCircle2,
} from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import { StatusChip, Letter, useToast } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import FamilyMessagesSection from './_components/FamilyMessagesSection'

interface ArchiveData {
  student: { name: string; class_name: string; class_id: number }
  learning_status: string
  last_update: string
  overview_30d: {
    homework_count: number
    avg_accuracy: number
    wrong_count: number
    practice_count: number
    review_count: number
    mastered_wrong: number
    needs_reinforcement: number
  }
  weak_points: { knowledge_point: string; error_count: number; mastery_status: string; suggested_action: string }[]
  error_remediation: {
    total_wrong: number; viewed_analysis: number; completed_practice: number;
    completed_review: number; initial_mastery: number; needs_reinforcement: number;
  }
  reports: { id: number; title: string; report_type: string; created_at: string; share_token: string }[]
  teacher_suggestion: string
}

function statusInfo(s: string) {
  switch (s) {
    case 'stable': return { label: '学得扎实', variant: 'success' as const }
    case 'normal': return { label: '稳步学习中', variant: 'info' as const }
    case 'needs_reinforcement': return { label: '需要多陪一陪', variant: 'warning' as const }
    default: return { label: '刚开始，数据还少', variant: 'neutral' as const }
  }
}

function reportTypeLabel(t: string) {
  switch (t) {
    case 'weekly_report': return '周期周报'
    case 'monthly_report': return '月度报告'
    case 'period_report': return '阶段报告'
    default: return '单次报告'
  }
}

export default function ParentDashboardPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const toast = useToast()
  const classId = searchParams.get('classId')
  const studentName = searchParams.get('studentName')

  // item 17: 陪练打卡状态
  const [receiptNote, setReceiptNote] = useState('')
  const [receiptSubmitting, setReceiptSubmitting] = useState(false)
  const [receiptDone, setReceiptDone] = useState(false)

  // Wave2-A2: 优先 parent_session token；兜底 view_code（旧客户端）
  // 都来自 localStorage，读出前 url 传 null 跳过请求
  const [auth, setAuth] = useState<{ token: string; viewCode: string } | null>(null)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('parent_children')
      const list = raw ? JSON.parse(raw) : []
      const me = Array.isArray(list)
        ? list.find((c: { classId: string; studentName: string; token?: string; viewCode?: string }) =>
            c.classId === classId && c.studentName === studentName)
        : null
      setAuth({
        token: me?.token || '',
        viewCode: me?.viewCode || localStorage.getItem('parent_view_code') || '',
      })
    } catch {
      setAuth({ token: '', viewCode: localStorage.getItem('parent_view_code') || '' })
    }
  }, [classId, studentName])
  const viewCode = auth?.viewCode ?? null

  useEffect(() => {
    if (!classId || !studentName) router.replace('/p')
  }, [classId, studentName, router])

  // 构造鉴权 query：token 优先，view_code 兜底
  const authQuery = (() => {
    if (!auth || !classId || !studentName) return null
    if (auth.token) return `token=${encodeURIComponent(auth.token)}`
    if (auth.viewCode) {
      return `class_id=${classId}&student_name=${encodeURIComponent(studentName)}&view_code=${encodeURIComponent(auth.viewCode)}`
    }
    return null
  })()

  const archiveUrl = authQuery ? `/api/parent/learning-archive?${authQuery}` : null
  const { data, loading, error } = useApi<ArchiveData>(archiveUrl)

  // item 18: 老师推送的正向时刻
  const momentsUrl = authQuery ? `/api/parent/positive-moments?${authQuery}` : null
  const { data: momentsData } = useApi<{
    moments: { id: number; sender_name: string; content: string; created_at: string }[]
  }>(momentsUrl)

  if (!classId || !studentName) return null

  if (loading || archiveUrl === null) {
    return (
      <MobileFrame>
        <div className="flex-1 flex items-center justify-center pt-32 text-n-400 text-[13px] inline-flex gap-2">
          <Loader2 size={16} className="animate-spin text-parent" /> 加载学习档案...
        </div>
      </MobileFrame>
    )
  }

  if (error) {
    return (
      <MobileFrame>
        <div className="px-6 pt-20 flex flex-col items-center text-center">
          <AlertCircle size={28} className="text-danger mb-3" />
          <p className="text-[14px] text-danger mb-4">{error}</p>
          <button
            onClick={() => router.push('/p')}
            className="px-5 h-9 rounded-md bg-parent text-white text-[13px]"
          >
            返回登录
          </button>
        </div>
      </MobileFrame>
    )
  }

  if (!data) return null
  const { student, learning_status, last_update, overview_30d, weak_points, error_remediation, reports, teacher_suggestion } = data
  const s = statusInfo(learning_status)

  const grouped = reports.reduce((acc, r) => {
    const t = r.report_type || 'single'
    if (!acc[t]) acc[t] = []
    acc[t].push(r)
    return acc
  }, {} as Record<string, typeof reports>)

  const masteryPct = error_remediation.total_wrong > 0
    ? Math.round((error_remediation.initial_mastery / error_remediation.total_wrong) * 100)
    : 0

  // item 16: 把数据翻译成家长一句话能看懂的总结
  const plainSummary = (() => {
    const acc = overview_30d.avg_accuracy
    const accWord = acc >= 85 ? '掌握得很不错' : acc >= 70 ? '整体还可以' : acc >= 50 ? '还有提升空间' : '最近有点吃力'
    const parts: string[] = []
    if (overview_30d.homework_count > 0) {
      parts.push(`最近一个月，${student.name}完成了 ${overview_30d.homework_count} 次作业，平均每次答对 ${acc}%，${accWord}。`)
    } else {
      parts.push(`最近一个月还没有作业记录，等老师布置作业后这里就会有数据。`)
    }
    if (error_remediation.needs_reinforcement > 0) {
      parts.push(`目前还有 ${error_remediation.needs_reinforcement} 道做错的题需要再练一练。`)
    } else if (error_remediation.total_wrong > 0) {
      parts.push(`做错的题大多已经弄懂了，保持得不错。`)
    }
    return parts.join('')
  })()

  // item 17: 「在家怎么帮」——把数据变成家长能落地的具体动作
  const helpTips: string[] = []
  if (error_remediation.needs_reinforcement > 0) {
    helpTips.push(`和孩子一起把还没弄懂的 ${error_remediation.needs_reinforcement} 道错题再做一遍，做对了就给点鼓励。`)
  }
  if (weak_points.length > 0) {
    helpTips.push(`这周可以重点陪孩子练「${weak_points[0].knowledge_point}」——他在这里错得比较多。`)
  }
  if (overview_30d.avg_accuracy >= 85) {
    helpTips.push(`孩子最近学得很扎实，多肯定他的努力，保持现在的节奏就好。`)
  } else if (overview_30d.homework_count === 0) {
    helpTips.push(`提醒孩子按时完成老师布置的作业，先把习惯养起来。`)
  }
  if (helpTips.length === 0) {
    helpTips.push(`陪孩子聊聊今天学了什么、让他讲给你听，就是很好的复习。`)
  }

  const submitReceipt = async () => {
    setReceiptSubmitting(true)
    try {
      const payload: Record<string, unknown> = { note: receiptNote.trim() }
      if (auth?.token) {
        payload.token = auth.token
      } else {
        payload.class_id = Number(classId)
        payload.student_name = studentName
        payload.view_code = viewCode || ''
      }
      const res = await apiSend<{ message: string }>('/api/parent/practice-receipt', 'POST', payload)
      setReceiptDone(true)
      toast(res.message, 'success')
    } catch (err) {
      toast(errorMessage(err, '提交失败，请重试'), 'error')
    } finally {
      setReceiptSubmitting(false)
    }
  }

  return (
    <MobileFrame>
      {/* 顶部品牌行 */}
      <div className="px-5 pt-2 pb-4 flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-parent text-white flex items-center justify-center text-[12px] font-bold">砺</div>
          <span className="text-[13.5px] font-medium text-n-800">砺学 · 家长档案</span>
        </div>
        <button
          onClick={() => {
            localStorage.removeItem('parent_class_id')
            localStorage.removeItem('parent_student_name')
            localStorage.removeItem('parent_view_code')
            router.push('/p')
          }}
          className="text-[11.5px] text-n-500 hover:text-n-700 px-2 py-1"
        >
          切换
        </button>
      </div>

      <div className="pb-10 space-y-5">
        {/* 学生信息卡 */}
        <section className="px-4">
          <div className="bg-white border border-n-200 rounded-2xl p-5">
            <div className="flex items-start justify-between gap-3 mb-2">
              <div className="min-w-0">
                <h1 className="font-serif text-[24px] font-semibold text-n-900 leading-tight tracking-tight">{student.name}</h1>
                <div className="text-[12.5px] text-n-500 mt-1">{student.class_name}</div>
              </div>
              <StatusChip status={s.label} variant={s.variant} />
            </div>
            {last_update ? (
              <div className="text-[11.5px] text-n-400 mt-1 font-mono tabular">
                最近更新：{last_update.replace('T', ' ').slice(0, 16)}
              </div>
            ) : null}
          </div>
        </section>

        {/* item 16: 一句话总结——家长一眼看懂 */}
        <section className="px-4">
          <div className="bg-parent-soft/60 border border-parent/20 rounded-2xl p-4">
            <div className="text-[12px] font-medium text-parent-fg mb-1 inline-flex items-center gap-1.5">
              <Sparkles size={13} /> 一句话了解孩子近况
            </div>
            <p className="text-[13.5px] text-n-800 leading-relaxed">{plainSummary}</p>
          </div>
        </section>

        {/* 最近一个月 */}
        <section className="px-4">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 className="text-[15px] font-serif font-semibold text-n-900">最近一个月</h2>
          </div>
          <div className="bg-white border border-n-200 rounded-2xl p-4 grid grid-cols-3 gap-3">
            <Mini label="完成作业" value={overview_30d.homework_count} unit="次" />
            <Mini label="平均正确率" value={overview_30d.avg_accuracy} unit="%" tone={overview_30d.avg_accuracy >= 80 ? 'success' : overview_30d.avg_accuracy >= 60 ? 'warning' : 'danger'} />
            <Mini label="做错的题" value={overview_30d.wrong_count} unit="题" tone="danger" />
            <Mini label="练习巩固" value={overview_30d.practice_count} unit="题" />
            <Mini label="复习回顾" value={overview_30d.review_count} unit="次" />
            <Mini label="已学会的错题" value={overview_30d.mastered_wrong} unit="题" tone="success" />
          </div>
        </section>

        {/* 错题补救进度 */}
        <section className="px-4">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 className="text-[15px] font-serif font-semibold text-n-900">错题订正进度</h2>
            <span className="text-[11px] text-n-400">已弄懂 <span className="font-mono tabular text-parent">{masteryPct}%</span></span>
          </div>
          <div className="bg-white border border-n-200 rounded-2xl p-4">
            <div className="grid grid-cols-3 gap-3 mb-3">
              <Mini label="做错的题" value={error_remediation.total_wrong} unit="题" tone="danger" small />
              <Mini label="看过讲解" value={error_remediation.viewed_analysis} unit="题" tone="info" small />
              <Mini label="已学会" value={error_remediation.initial_mastery} unit="题" tone="success" small />
            </div>
            {error_remediation.total_wrong > 0 ? (
              <>
                <div className="flex justify-between text-[11px] text-n-500 mb-1.5">
                  <span>掌握进度</span>
                  <span className="font-mono tabular">{masteryPct}%</span>
                </div>
                <div className="h-2 bg-n-100 rounded-full overflow-hidden">
                  <div className="h-full bg-parent rounded-full transition-all" style={{ width: `${masteryPct}%` }} />
                </div>
                <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-n-150">
                  <Mini label="练习巩固" value={error_remediation.completed_practice} unit="题" small />
                  <Mini label="还要再练" value={error_remediation.needs_reinforcement} unit="题" tone="warning" small />
                </div>
              </>
            ) : null}
          </div>
        </section>

        {/* 薄弱知识点 */}
        {weak_points.length > 0 ? (
          <section className="px-4">
            <div className="flex items-baseline justify-between mb-2.5">
              <h2 className="text-[15px] font-serif font-semibold text-n-900">孩子学得吃力的地方</h2>
              <span className="text-[11px] text-n-400">可以在家多留意</span>
            </div>
            <div className="bg-white border border-n-200 rounded-2xl p-4 space-y-3">
              {weak_points.slice(0, 5).map((wp, i) => (
                <div key={wp.knowledge_point}>
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-parent-soft text-parent-fg text-[11px] font-semibold flex items-center justify-center shrink-0 font-mono">{i + 1}</span>
                      <span className="text-[13px] text-n-900 truncate">{wp.knowledge_point}</span>
                    </div>
                    <span className="text-[11.5px] text-danger font-mono tabular shrink-0">错 {wp.error_count} 次</span>
                  </div>
                  {wp.suggested_action ? (
                    <p className="text-[11.5px] text-n-500 ml-7 leading-relaxed">{wp.suggested_action}</p>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* item 17: 在家怎么帮 + 陪练打卡 */}
        <section className="px-4">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 className="text-[15px] font-serif font-semibold text-n-900 inline-flex items-center gap-1.5">
              <Home size={14} className="text-parent" /> 在家可以这样帮
            </h2>
          </div>
          <div className="bg-white border border-n-200 rounded-2xl p-4 space-y-3">
            <ul className="space-y-2">
              {helpTips.map((t, i) => (
                <li key={i} className="flex gap-2 text-[13px] text-n-700 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-parent-soft text-parent-fg text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 font-mono">
                    {i + 1}
                  </span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
            <div className="pt-3 border-t border-n-150">
              {receiptDone ? (
                <div className="flex items-center gap-2 text-[13px] text-success">
                  <CheckCircle2 size={16} /> 今天已陪练打卡，老师已收到 👍
                </div>
              ) : (
                <>
                  <div className="text-[12px] text-n-600 mb-1.5">
                    陪孩子练习后点一下打卡，让老师看到孩子在家的努力：
                  </div>
                  <textarea
                    value={receiptNote}
                    onChange={e => setReceiptNote(e.target.value)}
                    rows={2}
                    placeholder="想对老师说点什么？（选填，例如：今天数学练得很认真）"
                    className="w-full px-3 py-2 rounded-lg border border-n-200 text-[13px] outline-none focus:border-parent resize-none"
                  />
                  <button
                    onClick={submitReceipt}
                    disabled={receiptSubmitting}
                    className="mt-2 w-full h-10 rounded-lg bg-parent text-white text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {receiptSubmitting ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <CheckCircle2 size={15} />
                    )}
                    今天陪练了，打个卡
                  </button>
                </>
              )}
            </div>
          </div>
        </section>

        {/* 学习报告 */}
        <section className="px-4">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 className="text-[15px] font-serif font-semibold text-n-900">老师的学习报告</h2>
          </div>
          {reports.length === 0 ? (
            <div className="bg-white border border-n-200 rounded-2xl p-8 text-center">
              <FileText size={22} className="text-n-300 mx-auto mb-2" />
              <p className="text-[13px] text-n-500">暂无学习报告</p>
              <p className="text-[11.5px] text-n-400 mt-1">老师生成报告后会显示在这里</p>
            </div>
          ) : (
            <div className="space-y-3">
              {Object.entries(grouped).map(([type, group]) => (
                <div key={type}>
                  <div className="text-[11px] font-medium text-n-500 mb-1.5 uppercase tracking-wider">{reportTypeLabel(type)}</div>
                  <div className="space-y-2">
                    {group.map(r => (
                      <div key={r.id} className="bg-white border border-n-200 rounded-xl p-4">
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <div className="min-w-0">
                            <div className="font-serif text-[15px] font-semibold text-n-900 leading-snug">{r.title}</div>
                            <div className="text-[11px] text-n-400 mt-1 font-mono tabular">{r.created_at.replace('T', ' ').slice(0, 16)}</div>
                          </div>
                          <span className="chip bg-parent-soft text-parent-fg shrink-0">{reportTypeLabel(r.report_type)}</span>
                        </div>
                        <div className="flex gap-2 mt-3">
                          <button
                            onClick={() => router.push(`/p/report/${r.share_token}`)}
                            className="flex-1 h-10 rounded-lg bg-parent text-white text-[13px] font-medium inline-flex items-center justify-center gap-1.5"
                          >
                            查看报告 <ArrowRight size={13} />
                          </button>
                          <button
                            onClick={() => window.open(`/p/report/${r.share_token}`, '_blank')}
                            className="h-10 px-4 rounded-lg border border-n-200 text-n-700 text-[12.5px] inline-flex items-center gap-1"
                          >
                            <ExternalLink size={12} /> 新窗口
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* item 18: 老师的鼓励（正向时刻） */}
        {momentsData && momentsData.moments.length > 0 ? (
          <section className="px-4">
            <div className="flex items-baseline justify-between mb-2.5">
              <h2 className="text-[15px] font-serif font-semibold text-n-900 inline-flex items-center gap-1.5">
                <Sparkles size={13} className="text-parent" /> 老师的鼓励
              </h2>
            </div>
            <div className="space-y-2">
              {momentsData.moments.map(m => (
                <div key={m.id} className="bg-parent-soft/40 border border-parent/15 rounded-2xl p-4">
                  <p className="text-[13.5px] text-n-800 leading-relaxed whitespace-pre-line">{m.content}</p>
                  <div className="text-[11px] text-n-400 mt-2">
                    {m.sender_name} · {m.created_at.replace('T', ' ').slice(5, 16)}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* 老师寄语 */}
        {teacher_suggestion ? (
          <section className="px-4">
            <div className="flex items-baseline justify-between mb-2.5">
              <h2 className="text-[15px] font-serif font-semibold text-n-900 inline-flex items-center gap-1.5">
                <Heart size={13} className="text-parent" /> 老师寄语
              </h2>
            </div>
            <div className="bg-white border border-n-200 rounded-2xl p-5">
              <Letter author={{ name: '王雪老师', role: '班主任' }}>
                <p className="whitespace-pre-line">{teacher_suggestion}</p>
              </Letter>
            </div>
          </section>
        ) : null}

        {/* item 20: 家校留言会话 */}
        {auth && (auth.token || auth.viewCode) ? (
          <FamilyMessagesSection
            classId={classId}
            studentName={studentName}
            token={auth.token}
            viewCode={auth.viewCode}
          />
        ) : null}

        {/* 学习画像 入口 */}
        <section className="px-4">
          <button
            onClick={() => router.push(`/p/student-profile?classId=${classId}&studentName=${encodeURIComponent(studentName)}`)}
            className="w-full bg-white border border-n-200 rounded-2xl p-4 flex items-center gap-3 active:scale-[0.99]"
          >
            <div className="w-11 h-11 rounded-xl bg-parent-soft text-parent flex items-center justify-center shrink-0">
              <BookOpen size={20} strokeWidth={1.75} />
            </div>
            <div className="flex-1 text-left min-w-0">
              <div className="text-[14px] font-medium text-n-900">查看孩子的完整学习情况</div>
              <div className="text-[11.5px] text-n-500 mt-0.5">成绩走势、薄弱环节、老师的分析建议</div>
            </div>
            <ChevronRight size={16} className="text-n-400 shrink-0" />
          </button>
        </section>
      </div>
    </MobileFrame>
  )
}

function Mini({ label, value, unit, tone, small }: { label: string; value: number; unit: string; tone?: 'success' | 'warning' | 'danger' | 'info'; small?: boolean }) {
  const c = tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'danger' ? 'text-danger' : tone === 'info' ? 'text-info' : 'text-parent'
  return (
    <div>
      <div className="text-[11px] text-n-500 mb-0.5">{label}</div>
      <div className="inline-flex items-baseline gap-0.5">
        <span className={`font-mono font-semibold tabular ${c} ${small ? 'text-[18px]' : 'text-[22px]'}`}>{value}</span>
        <span className="text-[11px] text-n-400">{unit}</span>
      </div>
    </div>
  )
}
