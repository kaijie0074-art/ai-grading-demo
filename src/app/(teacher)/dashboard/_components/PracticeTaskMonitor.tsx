'use client'

import { useState, Fragment } from 'react'
import { Users, Loader2, ClipboardCheck, Target, ChevronLeft, ChevronRight } from 'lucide-react'
import { StatCard, Avatar } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiGet } from '@/lib/api-client'
import { Shell, Loading, ErrorLine, rateClass, type NavFn } from './shared'

// ========== 专项练习详情（教师监控）==========
interface PracticeTaskDetail {
  id: number
  title: string
  class_id: number | null
  class_name: string
  knowledge_points: string[]
  items: { question_id: number | null; knowledge_point: string; question_text: string; standard_answer: string; difficulty: number }[]
  deadline: string | null
  pass_threshold: number
  status: string
  created_at: string
  progresses: {
    id: number
    student_name: string
    current_index: number
    correct_count: number
    attempt_count: number
    status: string
    completed_at: string | null
    finaltest_score: number | null
    finaltest_passed: number
    started_at: string
    updated_at: string
  }[]
}

const PROGRESS_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  in_progress: { label: '练习中', cls: 'bg-info-soft text-info' },
  done_practice: { label: '已做完', cls: 'bg-warning-soft text-warning' },
  passed: { label: '已通过', cls: 'bg-success-soft text-success' },
  failed_final: { label: '终测未过', cls: 'bg-danger-soft text-danger' },
}

type StudentAttempt = { item_index: number; is_correct: number | null; student_answer: string | null; ai_explanation: string | null; created_at: string }

export function PracticeTaskMonitorView({ taskId, backClassId, nav }: { taskId: string; backClassId: string | null; nav: NavFn }) {
  const { data, loading, error } = useApi<PracticeTaskDetail>(`/api/practice-tasks/${taskId}`)
  const [expandedStudent, setExpandedStudent] = useState<string | null>(null)
  const [studentAttempts, setStudentAttempts] = useState<Record<string, StudentAttempt[]>>({})

  const back = () => backClassId ? nav({ view: 'class', class_id: backClassId }) : nav({})

  const toggleStudent = async (name: string) => {
    if (expandedStudent === name) {
      setExpandedStudent(null)
      return
    }
    setExpandedStudent(name)
    if (studentAttempts[name]) return
    try {
      const d = await apiGet<{ attempts?: StudentAttempt[] }>(`/api/practice-tasks/${taskId}/attempts?student_name=${encodeURIComponent(name)}`)
      setStudentAttempts(prev => ({ ...prev, [name]: d.attempts || [] }))
    } catch { /* ignore */ }
  }

  if (loading) return <Shell title="加载中..." back={back}><Loading /></Shell>
  if (error || !data) return <Shell title="错误" back={back}><ErrorLine message={error} /></Shell>

  const total = data.progresses.length
  const passed = data.progresses.filter(p => p.status === 'passed').length
  const donePractice = data.progresses.filter(p => p.status === 'done_practice').length
  const inProgress = data.progresses.filter(p => p.status === 'in_progress').length

  return (
    <Shell
      title={data.title}
      subtitle={`${data.class_name || '未关联班级'} · ${data.items.length} 道练习题 · 派给 ${total} 名学生${data.deadline ? ` · 截止 ${data.deadline}` : ''}`}
      back={back}
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="派发人数" value={total} unit="人" tone="info" icon={Users} />
        <StatCard label="练习中" value={inProgress} unit="人" tone="warning" icon={Loader2} />
        <StatCard label="已做完" value={donePractice} unit="人" tone="accent" icon={ClipboardCheck} />
        <StatCard label="已通过" value={passed} unit="人" tone="success" icon={Target} />
      </div>

      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">本次涉及知识点</h3>
        </header>
        <div className="p-4 flex flex-wrap gap-2">
          {data.knowledge_points.map(kp => (
            <span key={kp} className="chip bg-teacher-soft text-teacher">{kp}</span>
          ))}
        </div>
      </section>

      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-n-900">学生进度</h3>
          <span className="text-[11.5px] text-n-500">点击学生展开答题记录</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-n-50 text-[11.5px] text-n-500">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">姓名</th>
                <th className="px-2 py-2.5 text-left font-medium">状态</th>
                <th className="px-2 py-2.5 text-right font-medium">进度</th>
                <th className="px-2 py-2.5 text-right font-medium">答对/尝试</th>
                <th className="px-2 py-2.5 text-right font-medium">正确率</th>
                <th className="px-2 py-2.5 text-left font-medium">最近活动</th>
                <th className="px-2 py-2.5 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-150">
              {data.progresses.map(p => {
                const acc = p.attempt_count > 0 ? Math.round((p.correct_count / p.attempt_count) * 100) : 0
                const cfg = PROGRESS_STATUS_LABEL[p.status] || { label: p.status, cls: 'bg-n-100 text-n-500' }
                return (
                  <Fragment key={p.id}>
                    <tr
                      onClick={() => toggleStudent(p.student_name)}
                      className="cursor-pointer hover:bg-n-50"
                    >
                      <td className="px-4 py-2.5">
                        <div className="inline-flex items-center gap-2">
                          <Avatar name={p.student_name} size={26} />
                          <span className="text-n-800 font-medium">{p.student_name}</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5">
                        <span className={`inline-flex items-center px-2 h-5 rounded-full text-[11px] ${cfg.cls}`}>{cfg.label}</span>
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular text-n-700">
                        {p.current_index}/{data.items.length}
                      </td>
                      <td className="px-2 py-2.5 text-right font-mono tabular text-n-700">
                        {p.correct_count}/{p.attempt_count}
                      </td>
                      <td className={`px-2 py-2.5 text-right font-mono tabular font-semibold ${p.attempt_count > 0 ? rateClass(acc) : 'text-n-400'}`}>
                        {p.attempt_count > 0 ? `${acc}%` : '—'}
                      </td>
                      <td className="px-2 py-2.5 text-[11.5px] text-n-500">{p.updated_at}</td>
                      <td className="px-2 py-2.5 text-n-400">{expandedStudent === p.student_name ? <ChevronLeft size={14} className="rotate-90" /> : <ChevronRight size={14} />}</td>
                    </tr>
                    {expandedStudent === p.student_name && (
                      <tr className="bg-n-50">
                        <td colSpan={7} className="p-4">
                          <StudentAttemptsView attempts={studentAttempts[p.student_name]} items={data.items} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  )
}

function StudentAttemptsView({
  attempts, items,
}: {
  attempts?: Array<{ item_index: number; is_correct: number | null; student_answer: string | null; ai_explanation: string | null; created_at: string }>
  items: { question_text: string; standard_answer: string; knowledge_point: string }[]
}) {
  if (!attempts) {
    return <div className="text-[12px] text-n-400 inline-flex items-center gap-1"><Loader2 size={11} className="animate-spin" /> 加载答题记录…</div>
  }
  if (attempts.length === 0) {
    return <div className="text-[12px] text-n-400">该学生还没开始做题</div>
  }
  return (
    <div className="space-y-2">
      <div className="text-[11.5px] text-n-500 mb-1">{attempts.length} 次答题记录</div>
      {attempts.map((a, i) => {
        const item = items[a.item_index]
        return (
          <div key={i} className="bg-white border border-n-200 rounded p-2.5 text-[12px]">
            <div className="flex items-center justify-between mb-1">
              <span className="text-n-500">第 {a.item_index + 1} 题 · {item?.knowledge_point || ''}</span>
              <span className={a.is_correct === 1 ? 'text-success' : 'text-danger'}>
                {a.is_correct === 1 ? '✓ 正确' : '✗ 错误'}
              </span>
            </div>
            <div className="text-n-700 mb-0.5">学生答：<span className="font-medium">{a.student_answer || '（空）'}</span></div>
            {a.is_correct !== 1 && item ? (
              <div className="text-n-500 mb-0.5">正确答案：{item.standard_answer}</div>
            ) : null}
            {a.ai_explanation ? (
              <div className="text-n-600 mt-1 pt-1 border-t border-n-100 whitespace-pre-wrap">
                <span className="text-ai text-[10.5px] mr-1">AI 解析:</span>{a.ai_explanation}
              </div>
            ) : null}
            <div className="text-[10.5px] text-n-400 mt-1">{a.created_at}</div>
          </div>
        )
      })}
    </div>
  )
}
