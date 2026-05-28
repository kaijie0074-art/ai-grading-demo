'use client'

import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { StatCard, Avatar, AIBlock } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { Shell, Loading, ErrorLine, rateTone, rateClass, type NavFn } from './shared'

// ========== 学生列表 ==========
type StudentRecord = { student_name: string; class_name: string; class_id: number; submission_count: number; answer_count: number; correctness_rate: number }

export function StudentsList({ nav }: { nav: NavFn }) {
  const { data, loading, error } = useApi<{ students: StudentRecord[] }>('/api/dashboard?view=students')

  const grouped: Record<string, StudentRecord[]> = {}
  if (data) {
    for (const s of data.students) {
      if (!grouped[s.student_name]) grouped[s.student_name] = []
      grouped[s.student_name].push(s)
    }
  }

  return (
    <Shell title="按学生分类" back={() => nav({})}>
      {loading ? <Loading /> : error ? <ErrorLine message={error} /> : !data || data.students.length === 0 ? (
        <div className="card p-10 text-center text-n-400 text-[13px]">暂无学生数据</div>
      ) : (
        <div className="card divide-y divide-n-150">
          {Object.entries(grouped).map(([name, records]) => {
            const totalAnswers = records.reduce((s, r) => s + Number(r.answer_count), 0)
            const totalSubs = records.reduce((s, r) => s + Number(r.submission_count), 0)
            const classes = records.map(r => r.class_name).join('、')
            return (
              <button
                key={name}
                onClick={() => nav({ view: 'student', student_name: name })}
                className="w-full px-5 py-4 flex items-center gap-3 hover:bg-n-50 transition text-left"
              >
                <Avatar name={name} size={36} />
                <div className="flex-1 min-w-0">
                  <div className="text-[14px] font-semibold text-n-900">{name}</div>
                  <div className="text-[11.5px] text-n-500 mt-0.5 tabular">
                    {classes} · <span className="font-mono">{totalSubs}</span> 次提交 ·
                    <span className="font-mono ml-0.5"> {totalAnswers}</span> 题
                  </div>
                </div>
                <ChevronRight size={14} className="text-n-300 shrink-0" />
              </button>
            )
          })}
        </div>
      )}
    </Shell>
  )
}

// ========== 学生详情 ==========
export function StudentDetail({ studentName, nav }: { studentName: string; nav: NavFn }) {
  const { data, loading, error } = useApi<{
    summary: { submission_count: number; answer_count: number; correct_count: number; correctness_rate: number }
    weakPoints: { tag: string; count: number }[]
    submissions: { id: number; submitted_at: string; total_score: number; max_score: number; homework_title: string; homework_id: number; details: { id: number; question_text: string; question_type: string; student_answer: string; is_correct: number; score: number; standard_answer: string; knowledge_point: string; order_index: number }[] }[]
    problems: { problem_reflected: string; test_point: string; knowledge_point: string; question_text: string }[]
  }>(`/api/dashboard?view=student&student_name=${encodeURIComponent(studentName)}`)
  const [expandedSub, setExpandedSub] = useState<number | null>(null)

  if (loading) return <Shell title={studentName} back={() => nav({ view: 'students' })}><Loading /></Shell>
  if (error || !data) return <Shell title={studentName} back={() => nav({ view: 'students' })}><ErrorLine message={error} /></Shell>

  return (
    <Shell
      title={studentName}
      subtitle={`${data.summary.submission_count} 次提交 · ${data.summary.answer_count} 题答题`}
      back={() => nav({ view: 'students' })}
    >
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="总答题数" value={data.summary.answer_count} unit="题" tone="info" />
        <StatCard label="答对数" value={data.summary.correct_count} unit="题" tone="success" />
        <StatCard label="正确率" value={data.summary.correctness_rate} unit="%" tone={rateTone(Number(data.summary.correctness_rate))} />
      </div>

      {data.weakPoints.length > 0 ? (
        <section className="card">
          <header className="px-4 h-12 border-b border-n-200 flex items-center">
            <h3 className="text-[13.5px] font-semibold text-n-900">薄弱错因</h3>
          </header>
          <div className="p-4 flex flex-wrap gap-2">
            {data.weakPoints.map(p => (
              <span key={p.tag} className="chip bg-danger-soft text-danger inline-flex items-center gap-1">
                {p.tag} <span className="font-mono tabular text-[10px] opacity-75">×{p.count}</span>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {data.problems.length > 0 ? (
        <AIBlock title="AI 问题分析">
          <div className="space-y-2">
            {data.problems.map((p, i) => (
              <div key={i} className="text-[12.5px] text-n-800 leading-relaxed">
                <span className="font-medium">{p.problem_reflected}</span>
                <span className="text-n-500 ml-1">· {p.knowledge_point || '未分类'} · {(p.question_text || '').slice(0, 40)}{(p.question_text || '').length > 40 ? '...' : ''}</span>
              </div>
            ))}
          </div>
        </AIBlock>
      ) : null}

      <section className="space-y-2.5">
        <h3 className="text-[14px] font-semibold text-n-900">提交历史</h3>
        {data.submissions.map(sub => {
          const rate = sub.max_score > 0 ? (sub.total_score / sub.max_score) * 100 : 0
          const open = expandedSub === sub.id
          return (
            <div key={sub.id} className="card overflow-hidden">
              <button
                onClick={() => setExpandedSub(open ? null : sub.id)}
                className="w-full px-4 py-3 flex items-center justify-between hover:bg-n-50 transition text-left"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <ChevronRight size={14} className={`text-n-400 transition-transform ${open ? 'rotate-90' : ''}`} />
                  <div className="min-w-0">
                    <div className="text-[13.5px] text-n-900 truncate">{sub.homework_title}</div>
                    <div className="text-[11px] text-n-500 mt-0.5 font-mono tabular">{sub.submitted_at?.slice(0, 16)}</div>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <span className={`font-mono tabular font-semibold ${rateClass(rate)}`}>
                    <span className="text-[15px]">{sub.total_score}</span>
                    <span className="text-[11px] text-n-400">/{sub.max_score}</span>
                  </span>
                </div>
              </button>
              {open ? (
                <div className="border-t border-n-200 overflow-x-auto">
                  <table className="w-full text-[12.5px]">
                    <thead className="bg-n-50 text-[11px] text-n-500">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium w-8">#</th>
                        <th className="px-3 py-2 text-left font-medium">题目</th>
                        <th className="px-3 py-2 text-center font-medium">答案</th>
                        <th className="px-3 py-2 text-center font-medium">结果</th>
                        <th className="px-3 py-2 text-left font-medium">知识点</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-n-150">
                      {sub.details.map((d, i) => (
                        <tr key={d.id} className={d.is_correct ? '' : 'bg-danger-soft/30'}>
                          <td className="px-3 py-2 text-n-400 font-mono tabular">{i + 1}</td>
                          <td className="px-3 py-2 max-w-xs truncate text-n-800">{d.question_text}</td>
                          <td className="px-3 py-2 text-center">
                            <span className={d.is_correct ? 'text-success' : 'text-danger'}>{d.student_answer || '—'}</span>
                            {!d.is_correct ? <span className="text-n-400 ml-1">/ {d.standard_answer}</span> : null}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {d.is_correct ? <span className="text-success">✓</span> : <span className="text-danger">✗</span>}
                          </td>
                          <td className="px-3 py-2 text-n-500 text-[11.5px]">{d.knowledge_point || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          )
        })}
      </section>
    </Shell>
  )
}
