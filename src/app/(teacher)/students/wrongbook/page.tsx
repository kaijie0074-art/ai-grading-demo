'use client'

import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { ChevronLeft, ChevronRight, BookOpen, AlertTriangle, Target, Repeat, Loader2 } from 'lucide-react'
import { StatCard, AIBlock, AISection, StatusChip } from '@/components/ui'
import { useApi } from '@/hooks/useApi'

interface WrongAnswer {
  answer_id: number
  student_answer: string
  standard_answer: string
  knowledge_point: string
  submitted_at: string
  homework_id: number
  homework_title: string
  question_text: string
  question_type: string
  order_index: number
  analysis: Record<string, unknown> | null
  practice_count: number
  attempt_count: number
  latest_attempt: Record<string, unknown> | null
  mastery_status: string
  is_repeat_error: boolean
  kp_error_count: number
}

interface WrongbookData {
  student_name: string
  total_wrong: number
  knowledge_points: string[]
  homeworks: { id: number; title: string }[]
  wrong_answers: WrongAnswer[]
}

interface KPStat {
  name: string
  count: number
  homework_count: number
  practice_completed: number
  mastered: number
  needs_work: number
}

export default function TeacherWrongbookPage() {
  const searchParams = useSearchParams()
  const studentName = searchParams.get('studentName') || ''
  const studentId = searchParams.get('studentId') || ''

  const [filterKP, setFilterKP] = useState('')
  const [filterMastery, setFilterMastery] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  // 教师视角：调 /api/teacher/student-wrongbook（教师 session + student 归属校验）
  // 旧实现误调 /api/student/wrongbook（要求 student session），教师没有学生 cookie 会 401
  const wrongbookUrl = (() => {
    if (!studentId) return null
    const params = new URLSearchParams({ student_id: studentId })
    if (filterKP) params.set('knowledge_point', filterKP)
    if (filterMastery) params.set('mastery_status', filterMastery)
    return `/api/teacher/student-wrongbook?${params}`
  })()
  const { data, loading } = useApi<WrongbookData>(wrongbookUrl)

  // 按知识点聚合统计
  const kpStats: KPStat[] = []
  if (data) {
    const map = new Map<string, KPStat>()
    for (const wa of data.wrong_answers) {
      const kp = wa.knowledge_point || '未分类'
      if (!map.has(kp)) map.set(kp, { name: kp, count: 0, homework_count: 0, practice_completed: 0, mastered: 0, needs_work: 0 })
      const stat = map.get(kp)!
      stat.count++
      if (wa.attempt_count > 0) stat.practice_completed++
      if (wa.mastery_status === '初步掌握') stat.mastered++
      if (wa.mastery_status === '仍需巩固' || wa.mastery_status === '待处理') stat.needs_work++
    }
    for (const [kp, stat] of Array.from(map.entries())) {
      const hwIds = new Set(data.wrong_answers.filter(wa => (wa.knowledge_point || '未分类') === kp).map(wa => wa.homework_id))
      stat.homework_count = hwIds.size
    }
    kpStats.push(...Array.from(map.values()))
    kpStats.sort((a, b) => b.count - a.count)
  }

  const summary = data ? {
    totalHomeworks: data.homeworks.length,
    totalWrong: data.total_wrong,
    pending: data.wrong_answers.filter(w => w.mastery_status === '待处理').length,
    practiceCompleted: data.wrong_answers.filter(w => w.attempt_count > 0).length,
    mastered: data.wrong_answers.filter(w => w.mastery_status === '初步掌握').length,
    repeatErrors: data.wrong_answers.filter(w => w.is_repeat_error).length,
  } : null

  const maxKpCount = Math.max(1, ...kpStats.map(k => k.count))

  if (!studentId) {
    return (
      <div className="py-16 text-center">
        <p className="text-n-500 text-[13px]">请从学生管理或作业结果页进入错题跟进（需带 studentId 参数）。</p>
        <Link href="/dashboard" className="text-teacher-fg hover:underline text-[12.5px] mt-3 inline-block">← 返回数据看板</Link>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="py-20 text-center text-n-400 inline-flex items-center justify-center gap-2 w-full">
        <Loader2 size={16} className="animate-spin" /> 加载错题数据...
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* 面包屑 */}
      <nav className="flex items-center gap-1.5 text-[12.5px] text-n-500">
        <Link href="/dashboard" className="hover:text-n-700 inline-flex items-center gap-1">
          <ChevronLeft size={12} /> 数据看板
        </Link>
        <span className="text-n-300">/</span>
        <span className="text-n-700">{studentName || data?.student_name || ''}</span>
        <span className="text-n-300">/</span>
        <span className="text-n-900 font-medium">错题跟进</span>
      </nav>

      {/* 顶部 KPI 行（5 卡） */}
      {summary ? (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <StatCard label="作业次数" value={summary.totalHomeworks} unit="次" tone="accent" icon={BookOpen} />
          <StatCard label="累计错题" value={summary.totalWrong} unit="题" tone="danger" icon={AlertTriangle} />
          <StatCard label="待处理" value={summary.pending} unit="题" tone="warning" />
          <StatCard label="初步掌握" value={summary.mastered} unit="题" tone="success" icon={Target} />
          <StatCard label="反复出错" value={summary.repeatErrors} unit="题" tone="danger" icon={Repeat} />
        </div>
      ) : null}

      {/* 按知识点聚合 */}
      {kpStats.length > 0 ? (
        <section className="card">
          <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-n-900">按知识点聚合</h2>
            <span className="text-[11.5px] text-n-500 font-mono tabular">{kpStats.length} 个</span>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-n-50 text-[11.5px] text-n-500">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium">知识点</th>
                  <th className="px-4 py-2.5 text-left font-medium w-48">错题数</th>
                  <th className="px-4 py-2.5 text-right font-medium">涉及作业</th>
                  <th className="px-4 py-2.5 text-right font-medium">练习完成率</th>
                  <th className="px-4 py-2.5 text-right font-medium">掌握情况</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-n-150">
                {kpStats.map(kp => {
                  const practiceRate = kp.count > 0 ? Math.round((kp.practice_completed / kp.count) * 100) : 0
                  return (
                    <tr key={kp.name} className="hover:bg-n-50">
                      <td className="px-4 py-2.5 font-medium text-n-900">{kp.name}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 max-w-32 h-1 bg-n-100 rounded-full overflow-hidden">
                            <div className="h-full bg-danger rounded-full" style={{ width: `${(kp.count / maxKpCount) * 100}%` }} />
                          </div>
                          <span className="font-mono tabular text-danger font-semibold w-8 text-right">{kp.count}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular text-n-700">{kp.homework_count}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular text-n-700">{practiceRate}%</td>
                      <td className="px-4 py-2.5 text-right text-[12px] font-mono tabular">
                        <span className="text-success">{kp.mastered}掌握</span>
                        <span className="text-n-300 mx-1">·</span>
                        <span className="text-warning">{kp.needs_work}待巩固</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* 筛选 */}
      <section className="card p-4">
        <div className="flex items-end gap-4 flex-wrap">
          <div>
            <label className="block text-[11.5px] font-medium text-n-600 mb-1">知识点</label>
            <select value={filterKP} onChange={e => setFilterKP(e.target.value)}
              className="h-8 px-2 rounded border border-n-200 text-[12.5px] text-n-700 outline-none focus:border-teacher">
              <option value="">全部</option>
              {data?.knowledge_points.map(kp => <option key={kp} value={kp}>{kp}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] font-medium text-n-600 mb-1">掌握状态</label>
            <select value={filterMastery} onChange={e => setFilterMastery(e.target.value)}
              className="h-8 px-2 rounded border border-n-200 text-[12.5px] text-n-700 outline-none focus:border-teacher">
              <option value="">全部</option>
              <option value="待处理">待处理</option>
              <option value="已看解析">已看解析</option>
              <option value="练习中">练习中</option>
              <option value="初步掌握">初步掌握</option>
              <option value="仍需巩固">仍需巩固</option>
            </select>
          </div>
        </div>
      </section>

      {/* 错题列表 */}
      {!data || data.wrong_answers.length === 0 ? (
        <div className="card py-16 text-center text-n-400 text-[13px]">暂无错题记录</div>
      ) : (
        <div className="space-y-3">
          {data.wrong_answers.map(wa => {
            const open = expandedId === wa.answer_id
            const masteryStatusForChip =
              wa.mastery_status === '初步掌握' ? '已掌握' :
              wa.mastery_status === '练习中' ? '巩固中' :
              wa.mastery_status === '仍需巩固' ? '需练习' :
              wa.mastery_status === '反复出错' ? '薄弱' :
              wa.mastery_status === '已看解析' ? '进行中' :
              '草稿'
            return (
              <div key={wa.answer_id} className="card overflow-hidden">
                <button
                  onClick={() => setExpandedId(open ? null : wa.answer_id)}
                  className="w-full px-4 py-3 hover:bg-n-50 transition flex items-center justify-between text-left"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className="text-[11.5px] text-n-500">{wa.homework_title}</span>
                      <span className="text-[11px] text-n-400 font-mono tabular">#{wa.order_index + 1}</span>
                      {wa.knowledge_point && (
                        <span className="chip bg-info-soft text-info">{wa.knowledge_point}</span>
                      )}
                      <StatusChip status={masteryStatusForChip} />
                      {wa.is_repeat_error && (
                        <span className="chip bg-danger-soft text-danger">
                          反复出错 <span className="font-mono tabular ml-0.5">×{wa.kp_error_count}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-n-800 truncate">{wa.question_text}</p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <div className="text-right text-[11.5px] font-mono tabular">
                      <span className="text-danger">{wa.student_answer || '—'}</span>
                      <span className="text-n-300 mx-1">/</span>
                      <span className="text-success">{wa.standard_answer}</span>
                    </div>
                    <ChevronRight size={14} className={`text-n-400 transition-transform ${open ? 'rotate-90' : ''}`} />
                  </div>
                </button>

                {open ? (
                  <div className="border-t border-n-150 px-4 py-4 space-y-3 bg-n-50/30">
                    <p className="text-[13px] text-n-800 leading-relaxed">{wa.question_text}</p>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-danger-soft rounded-md p-3">
                        <p className="text-[11.5px] font-medium text-danger mb-1">学生答案</p>
                        <p className="text-[13px] text-danger font-mono tabular">{wa.student_answer || '未作答'}</p>
                      </div>
                      <div className="bg-success-soft rounded-md p-3">
                        <p className="text-[11.5px] font-medium text-success mb-1">正确答案</p>
                        <p className="text-[13px] text-success font-mono tabular">{wa.standard_answer}</p>
                      </div>
                    </div>
                    {wa.analysis ? (
                      <AIBlock title="AI 分析">
                        {typeof wa.analysis.mistake_reason === 'string' && wa.analysis.mistake_reason && (
                          <AISection label="错因">{wa.analysis.mistake_reason}</AISection>
                        )}
                        {typeof wa.analysis.study_suggestion === 'string' && wa.analysis.study_suggestion && (
                          <AISection label="学习建议">{wa.analysis.study_suggestion}</AISection>
                        )}
                      </AIBlock>
                    ) : null}
                    <p className="text-[11px] text-n-400 font-mono tabular">提交时间：{wa.submitted_at?.slice(0, 16)}</p>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
