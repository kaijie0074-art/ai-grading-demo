'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Sparkles, ArrowRight, ClipboardCheck, BookOpen, Target, Loader2, AlertTriangle } from 'lucide-react'
import { StatCard } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { Shell, Loading, rateTone, rateClass, type NavFn } from './shared'

// ========== 答题卡批改情况详情 ==========
interface QStat {
  no: number
  type: string
  correct_answer: string
  knowledge_point: string
  total: number
  correct: number
  wrong: number
  unanswered: number
  accuracy: number
  answer_distribution: Record<string, { name: string; scan_id: number }[]>
  wrong_students: { name: string; student_answer: string; scan_id: number }[]
}
interface SheetStats {
  answer_sheet: { id: number; paper_name: string; template_id: string; class_name: string; created_at: string; total_questions: number; class_id: number | null }
  overview: { scan_count: number; gradable_questions: number; max_score: number; avg_score: number; avg_accuracy: number }
  per_question: QStat[]
  by_knowledge_point: { kp: string; total_questions: number; total_attempts: number; correct: number; accuracy: number }[]
  scans: { id: number; student_name: string | null; score: number; total: number; created_at: string }[]
}

const QTYPE_LABEL: Record<string, string> = {
  single_choice: '单选',
  multi_choice: '多选',
  judge: '判断',
  fill_blank: '填空',
}

export function AnswerSheetStatsView({ sheetId, backClassId, nav }: { sheetId: string; backClassId: string | null; nav: NavFn }) {
  const { data, loading, error } = useApi<SheetStats>(`/api/answer-sheets/${sheetId}/stats`)
  const [showAssign, setShowAssign] = useState(false)

  const back = () => backClassId ? nav({ view: 'class', class_id: backClassId }) : nav({ view: 'classes' })

  if (loading) return <Shell title="加载中..." back={back}><Loading /></Shell>
  if (error || !data) return <Shell title="错误" back={back}><div className="text-danger text-sm">{error || '加载失败'}</div></Shell>

  return (
    <Shell
      title={data.answer_sheet.paper_name}
      subtitle={`${data.answer_sheet.class_name || '未关联班级'} · 批改 ${data.overview.scan_count} 份 · 模板号 ${data.answer_sheet.template_id}`}
      back={back}
      actions={
        <div className="flex gap-2">
          {data.overview.scan_count > 0 && data.by_knowledge_point.length > 0 ? (
            <button
              onClick={() => setShowAssign(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-teacher text-white text-[12.5px] hover:opacity-90"
            >
              <Sparkles size={12} /> 派发专项练习
            </button>
          ) : null}
          <Link
            href={`/answer-sheets/${sheetId}`}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-n-200 text-[12.5px] text-n-700 hover:bg-n-100"
          >
            答题卡 / 扫描 <ArrowRight size={12} />
          </Link>
        </div>
      }
    >
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="批改份数" value={data.overview.scan_count} unit="份" tone="accent" icon={ClipboardCheck} />
        <StatCard label="可判分题" value={data.overview.gradable_questions} unit="题" tone="info" icon={BookOpen} />
        <StatCard label="平均得分" value={data.overview.avg_score} unit={`/ ${data.overview.max_score}`} tone="success" icon={Target} />
        <StatCard label="平均正确率" value={data.overview.avg_accuracy} unit="%" tone={rateTone(Number(data.overview.avg_accuracy))} icon={Sparkles} />
      </div>

      {data.by_knowledge_point.length > 0 && (
        <section className="card">
          <header className="px-4 h-12 border-b border-n-200 flex items-center">
            <h3 className="text-[13.5px] font-semibold text-n-900">知识点掌握情况</h3>
            <span className="text-[11.5px] text-n-500 ml-2">按正确率升序（薄弱在前）</span>
          </header>
          <div className="p-4 space-y-2">
            {data.by_knowledge_point.map(kp => (
              <div key={kp.kp}>
                <div className="flex items-center justify-between text-[12.5px] mb-1">
                  <span className="text-n-800 font-medium">{kp.kp}</span>
                  <span className="text-n-500">{kp.total_questions} 题 · {kp.correct}/{kp.total_attempts} 答对 · <span className={rateClass(Number(kp.accuracy))}>{kp.accuracy}%</span></span>
                </div>
                <div className="h-1.5 bg-n-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      Number(kp.accuracy) >= 80 ? 'bg-success' :
                      Number(kp.accuracy) >= 60 ? 'bg-info' :
                      Number(kp.accuracy) >= 50 ? 'bg-warning' : 'bg-danger'
                    }`}
                    style={{ width: `${Math.max(0, Math.min(100, Number(kp.accuracy)))}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
          <h3 className="text-[13.5px] font-semibold text-n-900">每题情况</h3>
          <span className="text-[11.5px] text-n-500">点开看错的学生 + 答案分布</span>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-n-50 text-[11.5px] text-n-500">
              <tr>
                <th className="px-3 py-2.5 text-left font-medium w-12">#</th>
                <th className="px-2 py-2.5 text-left font-medium w-14">题型</th>
                <th className="px-2 py-2.5 text-left font-medium">知识点</th>
                <th className="px-2 py-2.5 text-left font-medium w-20">正确答案</th>
                <th className="px-2 py-2.5 text-center font-medium w-14">对/错/未答</th>
                <th className="px-2 py-2.5 text-right font-medium w-16">正确率</th>
                <th className="px-2 py-2.5 text-left font-medium">错的学生</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-150">
              {data.per_question.map(q => (
                <QuestionStatRow key={q.no} q={q} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center">
          <h3 className="text-[13.5px] font-semibold text-n-900">批改记录（{data.scans.length}）</h3>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-n-50 text-[11.5px] text-n-500">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">学生</th>
                <th className="px-4 py-2.5 text-right font-medium">得分</th>
                <th className="px-4 py-2.5 text-left font-medium">时间</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-150">
              {data.scans.map(s => (
                <tr key={s.id}>
                  <td className="px-4 py-2.5 text-n-800">{s.student_name || <span className="text-n-400">未识别</span>}</td>
                  <td className="px-4 py-2.5 text-right font-mono tabular">
                    <span className={s.total > 0 ? rateClass((s.score / s.total) * 100) : 'text-n-400'}>
                      {s.total > 0 ? `${s.score}/${s.total}` : '—'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[12.5px] text-n-500">{s.created_at}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {showAssign && (
        <AssignPracticeModal
          stats={data}
          sheetId={sheetId}
          onClose={() => setShowAssign(false)}
          onDone={(taskId) => {
            setShowAssign(false)
            nav({ view: 'practice_task', id: String(taskId), class_id: backClassId || '' })
          }}
        />
      )}
    </Shell>
  )
}

function AssignPracticeModal({
  stats, sheetId, onClose, onDone,
}: {
  stats: SheetStats
  sheetId: string
  onClose: () => void
  onDone: (taskId: number) => void
}) {
  // 默认选中：所有 KP 正确率 < 60% 的
  const weakKps = stats.by_knowledge_point.filter(k => k.accuracy < 60).map(k => k.kp)
  const [selectedKps, setSelectedKps] = useState<string[]>(weakKps.length > 0 ? weakKps : stats.by_knowledge_point.slice(0, 3).map(k => k.kp))
  const [perKp, setPerKp] = useState(3)
  const [deadline, setDeadline] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  // 默认选中：错过任一被选 KP 题目的学生
  const studentsWhoErredOnSelected = (() => {
    const set = new Set<string>()
    for (const q of stats.per_question) {
      if (!selectedKps.includes(q.knowledge_point)) continue
      for (const s of q.wrong_students) set.add(s.name)
    }
    return Array.from(set)
  })()
  // 所有扫描里出现过的学生（候选池）
  const allStudents = Array.from(new Set(stats.scans.map(s => s.student_name).filter((x): x is string => !!x)))
  const [selectedStudents, setSelectedStudents] = useState<string[]>(studentsWhoErredOnSelected)

  // 当 selectedKps 变化，自动重算"默认勾选学生"
  useEffect(() => {
    const set = new Set<string>()
    for (const q of stats.per_question) {
      if (!selectedKps.includes(q.knowledge_point)) continue
      for (const s of q.wrong_students) set.add(s.name)
    }
    setSelectedStudents(Array.from(set))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKps.join('|')])

  const toggleKp = (kp: string) => {
    setSelectedKps(prev => prev.includes(kp) ? prev.filter(k => k !== kp) : [...prev, kp])
  }
  const toggleStudent = (name: string) => {
    setSelectedStudents(prev => prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name])
  }

  const totalQs = selectedKps.length * perKp

  const handleSubmit = async () => {
    setError('')
    if (selectedKps.length === 0) { setError('请至少选一个知识点'); return }
    if (selectedStudents.length === 0) { setError('请至少选一个学生'); return }
    setSubmitting(true)
    try {
      const data = await apiSend<{ id: number }>('/api/practice-tasks/from-answer-sheet', 'POST', {
        answer_sheet_id: Number(sheetId),
        knowledge_points: selectedKps,
        student_names: selectedStudents,
        questions_per_kp: perKp,
        deadline: deadline || null,
      })
      onDone(data.id)
    } catch (err) {
      setError(errorMessage(err, '创建失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        <header className="px-5 py-3 border-b border-n-200 flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-n-900">派发专项练习</h2>
          <button onClick={onClose} className="text-n-400 hover:text-n-700 text-xl leading-none">×</button>
        </header>
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 知识点 */}
          <div>
            <label className="block text-[12.5px] font-medium text-n-800 mb-1.5">薄弱知识点（默认选中正确率 &lt; 60% 的）</label>
            <div className="space-y-1.5 max-h-40 overflow-y-auto border border-n-200 rounded p-2">
              {stats.by_knowledge_point.length === 0 ? (
                <p className="text-[12px] text-n-400">该答题卡题目没标知识点，无法派发。请在新建答题卡时填知识点字段。</p>
              ) : stats.by_knowledge_point.map(kp => (
                <label key={kp.kp} className="flex items-center gap-2 text-[13px] cursor-pointer hover:bg-n-50 rounded px-1.5 py-1">
                  <input
                    type="checkbox"
                    checked={selectedKps.includes(kp.kp)}
                    onChange={() => toggleKp(kp.kp)}
                    className="w-4 h-4 accent-teacher"
                  />
                  <span className="flex-1">{kp.kp}</span>
                  <span className={`text-[11.5px] font-mono ${rateClass(kp.accuracy)}`}>{kp.accuracy}%</span>
                  <span className="text-[11px] text-n-400 ml-2">{kp.correct}/{kp.total_attempts}</span>
                </label>
              ))}
            </div>
          </div>

          {/* 题数 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12.5px] font-medium text-n-800 mb-1.5">每个知识点抽题数</label>
              <select
                value={perKp}
                onChange={e => setPerKp(parseInt(e.target.value))}
                className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
              >
                {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} 道</option>)}
              </select>
              <p className="mt-1 text-[11.5px] text-n-500">共 {totalQs} 道（推荐 5-10 道）</p>
            </div>
            <div>
              <label className="block text-[12.5px] font-medium text-n-800 mb-1.5">截止时间（可选）</label>
              <input
                type="date"
                value={deadline}
                onChange={e => setDeadline(e.target.value)}
                className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
              />
            </div>
          </div>

          {/* 学生 */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[12.5px] font-medium text-n-800">学生（默认勾选错过被选 KP 题目的）</label>
              <div className="text-[11.5px] flex gap-2">
                <button onClick={() => setSelectedStudents(allStudents)} className="text-teacher hover:underline">全选</button>
                <button onClick={() => setSelectedStudents([])} className="text-n-500 hover:underline">清空</button>
              </div>
            </div>
            <div className="space-y-1 max-h-40 overflow-y-auto border border-n-200 rounded p-2">
              {allStudents.length === 0 ? (
                <p className="text-[12px] text-n-400">还没批改过任何答题卡，无学生可选。</p>
              ) : allStudents.map(name => (
                <label key={name} className="flex items-center gap-2 text-[13px] cursor-pointer hover:bg-n-50 rounded px-1.5 py-1">
                  <input
                    type="checkbox"
                    checked={selectedStudents.includes(name)}
                    onChange={() => toggleStudent(name)}
                    className="w-4 h-4 accent-teacher"
                  />
                  <span>{name}</span>
                  {studentsWhoErredOnSelected.includes(name) ? (
                    <span className="text-[10.5px] text-warning bg-warning-soft px-1 py-0 rounded ml-auto">错过</span>
                  ) : null}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11.5px] text-n-500">已选 {selectedStudents.length} 名</p>
          </div>

          {error && (
            <div className="bg-danger-soft border border-danger/30 rounded p-2.5 text-[12.5px] text-danger flex items-start gap-2">
              <AlertTriangle size={13} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>
        <footer className="px-5 py-3 border-t border-n-200 flex items-center justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded border border-n-200 text-[13px] text-n-700 hover:bg-n-50">取消</button>
          <button
            onClick={handleSubmit}
            disabled={submitting || selectedKps.length === 0 || selectedStudents.length === 0}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-teacher text-white text-[13px] hover:opacity-90 disabled:bg-n-300"
          >
            {submitting ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
            {submitting ? '生成中…' : `派发给 ${selectedStudents.length} 名学生`}
          </button>
        </footer>
      </div>
    </div>
  )
}

function QuestionStatRow({ q }: { q: QStat }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <tr onClick={() => setOpen(o => !o)} className="cursor-pointer hover:bg-n-50">
        <td className="px-3 py-2.5 font-mono text-n-600">{String(q.no).padStart(2, '0')}</td>
        <td className="px-2 py-2.5 text-[11.5px] text-n-500">{QTYPE_LABEL[q.type] || q.type}</td>
        <td className="px-2 py-2.5 text-[12px] text-n-700">{q.knowledge_point || <span className="text-n-300">—</span>}</td>
        <td className="px-2 py-2.5 font-mono text-[12px] text-n-700">{q.correct_answer || <span className="text-n-300">—</span>}</td>
        <td className="px-2 py-2.5 text-center font-mono text-[11.5px]">
          <span className="text-success">{q.correct}</span>
          <span className="text-n-300 mx-0.5">/</span>
          <span className="text-danger">{q.wrong}</span>
          <span className="text-n-300 mx-0.5">/</span>
          <span className="text-n-500">{q.unanswered}</span>
        </td>
        <td className={`px-2 py-2.5 text-right font-mono tabular font-semibold ${q.correct + q.wrong > 0 ? rateClass(q.accuracy) : 'text-n-400'}`}>
          {q.correct + q.wrong > 0 ? `${q.accuracy}%` : '—'}
        </td>
        <td className="px-2 py-2.5">
          <div className="flex flex-wrap gap-1">
            {q.wrong_students.length === 0 ? (
              <span className="text-n-300 text-[11.5px]">—</span>
            ) : q.wrong_students.slice(0, 3).map(s => (
              <span key={s.scan_id} className="inline-flex items-center gap-1 px-2 h-5 rounded-full bg-danger-soft text-danger text-[11px]">
                {s.name}<span className="font-mono text-[10px] opacity-70">→{s.student_answer || '(空)'}</span>
              </span>
            ))}
            {q.wrong_students.length > 3 ? (
              <span className="text-[11px] text-n-500">+{q.wrong_students.length - 3}</span>
            ) : null}
          </div>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={7} className="bg-n-50 px-6 py-3">
            <div className="text-[11.5px] text-n-500 mb-2">学生答案分布：</div>
            <div className="flex flex-wrap gap-2">
              {Object.entries(q.answer_distribution).map(([ans, students]) => {
                const isCorrect = ans !== '__UNANSWERED__' && q.correct_answer && (
                  ans === q.correct_answer ||
                  (q.type === 'multi_choice' && ans.replace(/[^A-Za-z]/g,'').toUpperCase().split('').sort().join('') === q.correct_answer.replace(/[^A-Za-z]/g,'').toUpperCase().split('').sort().join(''))
                )
                const isUnanswered = ans === '__UNANSWERED__'
                const cls = isUnanswered ? 'bg-n-100 text-n-500'
                  : isCorrect ? 'bg-success-soft text-success'
                  : 'bg-danger-soft text-danger'
                return (
                  <div key={ans} className={`rounded-md px-2.5 py-1.5 text-[12px] ${cls}`}>
                    <div className="font-medium">{isUnanswered ? '(未作答)' : ans} <span className="opacity-70 text-[10.5px]">× {students.length}</span></div>
                    <div className="text-[11px] opacity-80 mt-0.5">
                      {students.map(s => s.name).join(', ')}
                    </div>
                  </div>
                )
              })}
            </div>
          </td>
        </tr>
      )}
    </>
  )
}
