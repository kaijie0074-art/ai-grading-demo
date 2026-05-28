'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  Users, ChevronRight, Sparkles, BookOpen, ClipboardCheck, Target, AlertTriangle, Loader2, Star,
} from 'lucide-react'
import { StatCard, ErrorTagChip, Avatar } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { Shell, Loading, ErrorLine, rateTone, rateClass, type NavFn } from './shared'

// ========== 班级列表 ==========
export function ClassesList({ nav }: { nav: NavFn }) {
  const { data, loading, error } = useApi<{ classes: { id: number; name: string; submission_count: number; student_count: number; avg_correctness: number }[] }>('/api/dashboard?view=classes')

  return (
    <Shell title="按班级分类" subtitle="点击班级查看详情" back={() => nav({})}>
      {loading ? <Loading /> : error ? <ErrorLine message={error} /> : !data || data.classes.length === 0 ? (
        <div className="card p-10 text-center text-n-400 text-[13px]">暂无班级数据</div>
      ) : (
        <div className="card divide-y divide-n-150">
          {data.classes.map(cls => (
            <button
              key={cls.id}
              onClick={() => nav({ view: 'class', class_id: String(cls.id) })}
              className="w-full px-5 py-4 flex items-center gap-3 hover:bg-n-50 transition text-left"
            >
              <div className="w-10 h-10 rounded-lg bg-teacher-soft text-teacher flex items-center justify-center shrink-0">
                <Users size={17} strokeWidth={1.75} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[14px] font-semibold text-n-900">{cls.name}</div>
                <div className="text-[11.5px] text-n-500 mt-0.5 tabular">
                  <span className="font-mono">{cls.student_count}</span> 名学生 ·
                  <span className="font-mono ml-0.5"> {cls.submission_count}</span> 次提交
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-[18px] font-mono font-semibold tabular ${rateClass(Number(cls.avg_correctness))}`}>
                  {cls.avg_correctness}%
                </div>
                <div className="text-[10.5px] text-n-400">正确率</div>
              </div>
              <ChevronRight size={14} className="text-n-300 shrink-0 ml-1" />
            </button>
          ))}
        </div>
      )}
    </Shell>
  )
}

// ========== 班级详情 ==========
export function ClassDetail({ classId, nav }: { classId: string; nav: NavFn }) {
  const { data, loading, error } = useApi<{
    class: { id: number; name: string }
    summary: { submission_count: number; student_count: number; answer_count: number; correct_count: number; avg_correctness: number }
    weakPoints: { tag: string; count: number }[]
    students: { student_name: string; submission_count: number; answer_count: number; correct_count: number; correctness_rate: number; weakPoints: { tag: string; count: number }[] }[]
  }>(`/api/dashboard?view=class&class_id=${classId}`)

  if (loading) return <Shell title="加载中..." back={() => nav({ view: 'classes' })}><Loading /></Shell>
  if (error || !data) return <Shell title="班级详情" back={() => nav({ view: 'classes' })}><ErrorLine message={error} /></Shell>

  return (
    <Shell
      title={data.class.name}
      subtitle={`${data.summary.student_count} 名学生 · ${data.summary.submission_count} 次提交`}
      back={() => nav({ view: 'classes' })}
      actions={
        <Link
          href={`/class-teaching-reports?class_id=${classId}`}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-ai text-white text-[12.5px] hover:opacity-90"
        >
          <Sparkles size={12} /> 生成教学建议
        </Link>
      }
    >
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="总答题数" value={data.summary.answer_count} unit="题" tone="info" icon={BookOpen} />
        <StatCard label="答对数" value={data.summary.correct_count} unit="题" tone="success" icon={ClipboardCheck} />
        <StatCard label="平均正确率" value={data.summary.avg_correctness} unit="%" tone={rateTone(Number(data.summary.avg_correctness))} icon={Target} />
      </div>

      {data.weakPoints.length > 0 ? (
        <section className="card">
          <header className="px-4 h-12 border-b border-n-200 flex items-center">
            <h3 className="text-[13.5px] font-semibold text-n-900">薄弱错因</h3>
          </header>
          <div className="p-4 flex flex-wrap gap-2">
            {data.weakPoints.map(p => (
              <span key={p.tag} className="chip bg-danger-soft text-danger inline-flex items-center gap-1">
                {p.tag}
                <span className="font-mono tabular ml-1 text-[10px] opacity-75">×{p.count}</span>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <ClassKeyQuestionsSection classId={classId} />
      <ClassAnswerSheetsSection classId={classId} nav={nav} />
      <ClassPracticeTasksSection classId={classId} nav={nav} />

      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-n-900">学生列表</h3>
          <span className="text-[11.5px] text-n-500">按正确率降序</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-n-50 text-[11.5px] text-n-500">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">姓名</th>
                <th className="px-4 py-2.5 text-right font-medium">提交</th>
                <th className="px-4 py-2.5 text-right font-medium">答题</th>
                <th className="px-4 py-2.5 text-right font-medium">正确率</th>
                <th className="px-4 py-2.5 text-left font-medium">薄弱错因</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-150">
              {data.students.map(stu => (
                <tr
                  key={stu.student_name}
                  onClick={() => nav({ view: 'student', student_name: stu.student_name })}
                  className="cursor-pointer hover:bg-n-50 transition"
                >
                  <td className="px-4 py-2.5">
                    <div className="inline-flex items-center gap-2">
                      <Avatar name={stu.student_name} size={26} />
                      <span className="text-n-800 font-medium">{stu.student_name}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular text-n-700">{stu.submission_count}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular text-n-700">{stu.answer_count}</td>
                  <td className={`px-4 py-2.5 text-right font-mono tabular font-semibold ${rateClass(Number(stu.correctness_rate))}`}>{stu.correctness_rate}%</td>
                  <td className="px-4 py-2.5">
                    <div className="flex gap-1 flex-wrap">
                      {stu.weakPoints.length === 0 ? <span className="text-n-400 text-[11.5px]">—</span> : stu.weakPoints.map(p => (
                        <ErrorTagChip key={p.tag}>{p.tag}</ErrorTagChip>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  )
}

// ========== 班级学情看板 ==========
export function ClassAnalytics({ classId, nav }: { classId: string; nav: NavFn }) {
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')

  const analyticsUrl = (() => {
    const params = new URLSearchParams({ view: 'class_analytics', class_id: classId })
    if (startDate) params.set('start_date', startDate)
    if (endDate) params.set('end_date', endDate)
    return `/api/dashboard?${params}`
  })()
  const { data, loading, error } = useApi<{
    class: { id: number; name: string }
    summary: Record<string, unknown> | null
    topWrongQuestions: Record<string, unknown>[]
    weakPoints: Record<string, unknown>[]
    classErrorReasons: { reason: string; count: number; student_count: number }[]
    focusStudents: { student_name: string; correctness_rate: number; submission_count: number }[]
  }>(analyticsUrl)

  if (loading) return <Shell title="班级学情" back={() => nav({ view: 'classes' })}><Loading /></Shell>
  if (error || !data) return <Shell title="班级学情" back={() => nav({ view: 'classes' })}><ErrorLine message={error} /></Shell>

  const s = data.summary

  return (
    <Shell
      title={`${data.class.name} · 学情看板`}
      subtitle="知识点热力 · 错因诊断 · 重点关注学生"
      back={() => nav({ view: 'classes' })}
    >
      {/* 时间筛选 */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12px] text-n-500">日期范围</span>
        <input
          type="date"
          value={startDate}
          onChange={e => setStartDate(e.target.value)}
          className="h-8 px-2 rounded border border-n-200 text-[12.5px] text-n-700 outline-none focus:border-teacher"
        />
        <span className="text-n-400 text-[12px]">至</span>
        <input
          type="date"
          value={endDate}
          onChange={e => setEndDate(e.target.value)}
          className="h-8 px-2 rounded border border-n-200 text-[12.5px] text-n-700 outline-none focus:border-teacher"
        />
        {(startDate || endDate) ? (
          <button onClick={() => { setStartDate(''); setEndDate('') }} className="text-[12px] text-n-500 hover:text-n-700 ml-1">清除</button>
        ) : null}
      </div>

      {s ? (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="平均正确率" value={`${s.avg_correctness ?? 0}`} unit="%" tone={rateTone(Number(s.avg_correctness || 0))} icon={Target} />
            <StatCard label="提交人数" value={String(s.student_count ?? '0')} unit="人" tone="accent" icon={Users} />
            <StatCard label="作业次数" value={String(s.homework_count ?? '0')} unit="次" tone="info" icon={ClipboardCheck} />
            <StatCard label="总错题数" value={String(s.wrong_count ?? '0')} unit={`已掌握 ${s.mastered_count ?? 0}`} tone="danger" icon={AlertTriangle} />
          </div>

          {/* 二级指标：横向小数字行，避免与主 KPI 行重复噪声 */}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-[11.5px] text-n-500 px-1">
            <span>提交次数 <span className="font-mono tabular text-n-800">{String(s.submission_count ?? '0')}</span></span>
            <span>同类练习 <span className="font-mono tabular text-n-800">{String(s.practice_count ?? 0)} 题</span></span>
            <span>周报数 <span className="font-mono tabular text-n-800">{String(s.report_count ?? 0)} 份</span></span>
          </div>

          {data.topWrongQuestions.length > 0 ? (
            <section className="card">
              <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
                <h3 className="text-[13.5px] font-semibold text-n-900">高频错题 Top 10</h3>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-n-50 text-[11.5px] text-n-500">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-medium">题目</th>
                      <th className="px-4 py-2.5 text-left font-medium">知识点</th>
                      <th className="px-4 py-2.5 text-right font-medium">错误人数</th>
                      <th className="px-4 py-2.5 text-right font-medium">错误率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-n-150">
                    {data.topWrongQuestions.map((q, i) => {
                      const rate = Number(q.error_rate ?? 0)
                      return (
                        <tr key={i} className="hover:bg-n-50">
                          <td className="px-4 py-2.5 max-w-md truncate text-n-800">{String(q.question_text ?? '')}</td>
                          <td className="px-4 py-2.5">
                            {q.knowledge_point ? <span className="chip bg-info-soft text-info">{String(q.knowledge_point)}</span> : <span className="text-n-400 text-[11.5px]">—</span>}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular text-danger">{String(q.error_count ?? '')}</td>
                          <td className="px-4 py-2.5 w-40">
                            <div className="flex items-center justify-end gap-2">
                              <div className="flex-1 max-w-24 h-1 bg-n-100 rounded-full overflow-hidden">
                                <div className="h-full bg-danger rounded-full" style={{ width: `${Math.max(0, Math.min(100, rate))}%` }} />
                              </div>
                              <span className="font-mono tabular text-danger w-10 text-right">{rate}%</span>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {data.weakPoints.length > 0 ? (
            <section className="card">
              <header className="px-4 h-12 border-b border-n-200 flex items-center">
                <h3 className="text-[13.5px] font-semibold text-n-900">薄弱知识点</h3>
              </header>
              <div className="p-4 space-y-3">
                {data.weakPoints.slice(0, 8).map((wp, i) => {
                  const totalErrors = Math.max(...data.weakPoints.map(x => Number(x.error_count || 0)))
                  const pct = totalErrors > 0 ? Math.round((Number(wp.error_count || 0) / totalErrors) * 100) : 0
                  return (
                    <div key={i}>
                      <div className="flex items-center justify-between text-[12.5px] mb-1">
                        <span className="text-n-800">{String(wp.knowledge_point ?? '')}</span>
                        <span className="text-n-500 font-mono tabular">
                          错 {String(wp.error_count ?? '0')} 次 · {String(wp.student_count ?? '0')} 人 ·
                          {wp.question_count ? <span className="ml-1">{String(wp.question_count)} 题</span> : null}
                        </span>
                      </div>
                      <div className="h-1.5 bg-n-100 rounded-full overflow-hidden">
                        <div className="h-full bg-danger rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}

          {data.classErrorReasons && data.classErrorReasons.length > 0 ? (
            <section className="card">
              <header className="px-4 h-12 border-b border-n-200 flex items-center">
                <h3 className="text-[13.5px] font-semibold text-n-900">班级高频错因</h3>
              </header>
              <div className="p-4 flex flex-wrap gap-2">
                {data.classErrorReasons.map((er, i) => (
                  <span key={i} className="chip bg-danger-soft text-danger inline-flex items-center gap-1.5">
                    {er.reason}
                    <span className="font-mono tabular text-[10.5px] opacity-80">×{er.count}</span>
                    <span className="text-[10px] text-n-500">· {er.student_count}人</span>
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <ClassKeyQuestionsSection classId={classId} />

          {data.focusStudents.length > 0 ? (
            <section className="card">
              <header className="px-4 h-12 border-b border-n-200 flex items-center">
                <h3 className="text-[13.5px] font-semibold text-n-900">重点关注学生 <span className="text-[11.5px] font-normal text-n-500 ml-1">（正确率 &lt; 60%）</span></h3>
              </header>
              <ul className="divide-y divide-n-150">
                {data.focusStudents.map(stu => (
                  <li key={stu.student_name} className="px-4 py-3 flex items-center gap-3 hover:bg-n-50">
                    <Avatar name={stu.student_name} size={28} />
                    <span className="text-[13.5px] text-n-800 flex-1 min-w-0 truncate">{stu.student_name}</span>
                    <span className="text-[12px] text-n-500 font-mono tabular shrink-0">{stu.submission_count} 次提交</span>
                    <span className="text-[14px] font-mono tabular font-semibold text-danger shrink-0">{stu.correctness_rate}%</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : (
        <div className="card p-10 text-center text-n-400 text-[13px]">该时间段内暂无数据</div>
      )}
    </Shell>
  )
}

// ========== 班级详情：答题卡批改 section ==========
interface ClassSheetItem {
  id: number
  paper_name: string
  template_id: string
  created_at: string
  scan_count: number
  class_id: number | null
}
function ClassAnswerSheetsSection({ classId, nav }: { classId: string; nav: NavFn }) {
  const { data, loading, error } = useApi<ClassSheetItem[]>(`/api/answer-sheets?class_id=${classId}`)
  const sheets = Array.isArray(data) ? data : []

  if (loading) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">答题卡批改</h3>
        </header>
        <div className="p-4 text-center text-n-400 text-[12.5px] inline-flex items-center gap-2 w-full justify-center">
          <Loader2 size={13} className="animate-spin" /> 加载中…
        </div>
      </section>
    )
  }
  if (error) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">答题卡批改</h3>
        </header>
        <div className="p-4 text-center text-danger text-[12.5px]">{error}</div>
      </section>
    )
  }
  if (sheets.length === 0) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-n-900">答题卡批改</h3>
          <Link href="/answer-sheets/new" className="text-[12px] text-teacher hover:underline">+ 新建答题卡</Link>
        </header>
        <div className="p-6 text-center text-[12.5px] text-n-500">
          该班级暂无答题卡。在 <Link href="/answer-sheets/new" className="text-teacher hover:underline">新建答题卡</Link> 时勾选"为班级生成专属卡"即可关联。
        </div>
      </section>
    )
  }
  return (
    <section className="card">
      <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
        <h3 className="text-[13.5px] font-semibold text-n-900">答题卡批改（{sheets.length}）</h3>
        <Link href="/answer-sheets/new" className="text-[12px] text-teacher hover:underline">+ 新建答题卡</Link>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-n-50 text-[11.5px] text-n-500">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">名称</th>
              <th className="px-4 py-2.5 text-left font-medium">模板号</th>
              <th className="px-4 py-2.5 text-right font-medium">批改份数</th>
              <th className="px-4 py-2.5 text-left font-medium">创建时间</th>
              <th className="px-4 py-2.5 w-12"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-n-150">
            {sheets.map(s => (
              <tr
                key={s.id}
                onClick={() => nav({ view: 'answer_sheet_stats', id: String(s.id), class_id: classId })}
                className="cursor-pointer hover:bg-n-50 transition"
              >
                <td className="px-4 py-2.5 text-n-800 font-medium">{s.paper_name}</td>
                <td className="px-4 py-2.5 font-mono text-[11.5px] text-n-500">{s.template_id}</td>
                <td className="px-4 py-2.5 text-right font-mono tabular text-n-700">{s.scan_count}</td>
                <td className="px-4 py-2.5 text-[12.5px] text-n-500">{s.created_at}</td>
                <td className="px-4 py-2.5 text-n-400"><ChevronRight size={14} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

// ========== 班级：备课重点题 section ==========
interface ClassKeyStats {
  total: number
  lesson_prep_count: number
  by_class: Array<{ class_id: number | null; class_name: string; count: number; top_kp: Array<{ knowledge_point: string; count: number }> }>
  by_knowledge_point: Array<{ knowledge_point: string; count: number; sample_class: string[] }>
  by_difficulty: Array<{ difficulty: number; count: number }>
}
function ClassKeyQuestionsSection({ classId }: { classId: string }) {
  const { data, loading, error } = useApi<ClassKeyStats>(`/api/teacher/key-question-stats?class_id=${classId}`)

  if (loading) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900 inline-flex items-center gap-1.5"><Star size={14} className="text-warning fill-warning" /> 备课重点题</h3>
        </header>
        <div className="p-4 text-center text-n-400 text-[12.5px] inline-flex items-center gap-2 w-full justify-center">
          <Loader2 size={13} className="animate-spin" /> 加载中…
        </div>
      </section>
    )
  }
  if (error) return null
  if (!data || data.total === 0) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900 inline-flex items-center gap-1.5"><Star size={14} className="text-warning fill-warning" /> 备课重点题</h3>
        </header>
        <div className="p-6 text-center text-[12.5px] text-n-500">
          该班级备课中暂无 ⭐ 标记的重点题。在备课页给题打 ⭐ 后即可在此汇总，预测学生易错点。
        </div>
      </section>
    )
  }

  return (
    <section className="card">
      <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
        <h3 className="text-[13.5px] font-semibold text-n-900 inline-flex items-center gap-1.5">
          <Star size={14} className="text-warning fill-warning" /> 备课重点题（预测易错点）
        </h3>
        <span className="text-[11.5px] text-n-500">
          共 <span className="font-mono text-warning font-medium">{data.total}</span> 道 · 来自 {data.lesson_prep_count} 份备课
        </span>
      </header>
      <div className="p-4 space-y-3">
        {data.by_knowledge_point.length > 0 && (
          <div>
            <div className="text-[12px] text-n-500 mb-1.5">按考点</div>
            <div className="flex flex-wrap gap-1.5">
              {data.by_knowledge_point.map(kp => (
                <span key={kp.knowledge_point} className="chip bg-warning-soft text-warning inline-flex items-center gap-1">
                  {kp.knowledge_point}
                  <span className="font-mono tabular text-[10px] opacity-80">×{kp.count}</span>
                </span>
              ))}
            </div>
          </div>
        )}
        {data.by_difficulty.length > 0 && (
          <div className="flex items-center gap-3 flex-wrap pt-1 border-t border-n-100">
            <span className="text-[11.5px] text-n-500">难度分布</span>
            {data.by_difficulty.map(d => (
              <span key={d.difficulty} className="inline-flex items-center gap-1 text-[12px]">
                <span className="text-warning">{'★'.repeat(d.difficulty)}{'☆'.repeat(5 - d.difficulty)}</span>
                <span className="text-n-600 font-mono">{d.count}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

// ========== 班级详情：专项练习 section ==========
interface PracticeTaskListItem {
  id: number
  title: string
  class_id: number | null
  class_name: string
  knowledge_points: string[]
  item_count: number
  deadline: string | null
  status: string
  total_students: number
  passed_students: number
  done_practice_students: number
  failed_final_students: number
  created_at: string
  updated_at: string
}
function ClassPracticeTasksSection({ classId, nav }: { classId: string; nav: NavFn }) {
  const { data, loading, error } = useApi<PracticeTaskListItem[]>(`/api/practice-tasks?class_id=${classId}`)
  const tasks = Array.isArray(data) ? data : []

  if (loading) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">专项练习</h3>
        </header>
        <div className="p-4 text-center text-n-400 text-[12.5px] inline-flex items-center gap-2 w-full justify-center">
          <Loader2 size={13} className="animate-spin" /> 加载中…
        </div>
      </section>
    )
  }
  if (error) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">专项练习</h3>
        </header>
        <div className="p-4 text-center text-danger text-[12.5px]">{error}</div>
      </section>
    )
  }
  if (tasks.length === 0) {
    return (
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">专项练习</h3>
        </header>
        <div className="p-6 text-center text-[12.5px] text-n-500">
          该班级还没派发过专项练习。在答题卡统计页里点"派发专项练习"按钮即可。
        </div>
      </section>
    )
  }
  return (
    <section className="card">
      <header className="px-4 h-12 border-b border-n-200 flex items-center">
        <h3 className="text-[13.5px] font-semibold text-n-900">专项练习（{tasks.length}）</h3>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-n-50 text-[11.5px] text-n-500">
            <tr>
              <th className="px-4 py-2.5 text-left font-medium">名称</th>
              <th className="px-2 py-2.5 text-left font-medium">知识点</th>
              <th className="px-2 py-2.5 text-right font-medium">题数</th>
              <th className="px-2 py-2.5 text-right font-medium">已完成/总人数</th>
              <th className="px-2 py-2.5 text-left font-medium">截止</th>
              <th className="px-2 py-2.5 w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-n-150">
            {tasks.map(t => (
              <tr
                key={t.id}
                onClick={() => nav({ view: 'practice_task', id: String(t.id), class_id: classId })}
                className="cursor-pointer hover:bg-n-50 transition"
              >
                <td className="px-4 py-2.5 text-n-800 font-medium">{t.title}</td>
                <td className="px-2 py-2.5 text-[11.5px] text-n-500">
                  {t.knowledge_points.slice(0, 3).join('、')}{t.knowledge_points.length > 3 ? '…' : ''}
                </td>
                <td className="px-2 py-2.5 text-right font-mono tabular text-n-700">{t.item_count}</td>
                <td className="px-2 py-2.5 text-right font-mono tabular">
                  <span className="text-success">{t.passed_students + t.done_practice_students}</span>
                  <span className="text-n-300 mx-0.5">/</span>
                  <span className="text-n-700">{t.total_students}</span>
                </td>
                <td className="px-2 py-2.5 text-[12px] text-n-500">{t.deadline || '—'}</td>
                <td className="px-2 py-2.5 text-n-400"><ChevronRight size={14} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
