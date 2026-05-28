'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Loader2, AlertCircle, Sparkles, Trophy,
} from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import QuestionText from '@/components/ui/QuestionText'
import type { TaskDetail, SubmitResp } from './_components/shared'
import { FeedbackCard } from './_components/FeedbackCard'
import { FinaltestEntryCard } from './_components/FinaltestEntryCard'
import { FailedFinalCard } from './_components/FailedFinalCard'

/**
 * 学生端专项练习页：入口容器/状态机。
 * 逐题作答、AI 答疑、终测等子组件拆分在 _components/ 下（原 730 行单文件）。
 */
export default function StudentPracticePage() {
  const params = useParams<{ id: string }>()
  const search = useSearchParams()
  const router = useRouter()
  const classId = search.get('classId')
  const studentName = search.get('studentName')

  const [data, setData] = useState<TaskDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [answer, setAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<SubmitResp | null>(null)

  const load = useCallback(async () => {
    if (!classId || !studentName) {
      router.replace('/s')
      return
    }
    setLoading(true)
    try {
      // 身份只信 student_session cookie；class_id / student_name 不再传
      const res = await fetch(`/api/student/practice-tasks/${params.id}`)
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || '加载失败')
      setData(d)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [classId, studentName, params.id, router])

  useEffect(() => { load() }, [load])

  const handleSubmit = async () => {
    if (!data || !classId || !studentName) return
    const idx = data.progress.current_index
    if (idx >= data.items.length) return
    if (!answer.trim()) { setError('请填写答案'); return }
    setSubmitting(true)
    setError('')
    setFeedback(null)
    try {
      const res = await fetch(`/api/student/practice-tasks/${params.id}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_index: idx,
          answer: answer.trim(),
        }),
      })
      const out = await res.json() as SubmitResp & { error?: string }
      if (!res.ok) throw new Error(out.error || '提交失败')
      setFeedback(out)
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  const handleNext = async () => {
    setFeedback(null)
    setAnswer('')
    await load()
  }

  const handleRetry = () => {
    setFeedback(null)
    setAnswer('')
  }

  if (loading) {
    return (
      <MobileFrame>
        <div className="flex-1 flex items-center justify-center pt-32 text-n-400 text-[13px] inline-flex gap-2">
          <Loader2 size={16} className="animate-spin text-student" /> 加载练习…
        </div>
      </MobileFrame>
    )
  }

  if (error && !data) {
    return (
      <MobileFrame>
        <div className="px-4 pt-6">
          <button onClick={() => router.back()} className="text-[12.5px] text-n-500 inline-flex items-center gap-1 mb-3">
            <ArrowLeft size={13} /> 返回
          </button>
          <div className="bg-danger-soft border border-danger/30 rounded-lg p-3 text-[13px] text-danger inline-flex gap-2 items-start">
            <AlertCircle size={14} className="shrink-0 mt-0.5" /> <span>{error}</span>
          </div>
        </div>
      </MobileFrame>
    )
  }

  if (!data) return null
  const { task, items, progress } = data
  const total = items.length
  const done = progress.current_index >= total
  const item = !done ? items[progress.current_index] : null
  const pct = total > 0 ? Math.round((progress.current_index / total) * 100) : 0

  return (
    <MobileFrame>
      <div className="px-4 pt-3 pb-8">
        <button onClick={() => router.push(`/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(studentName!)}`)} className="text-[12.5px] text-n-500 inline-flex items-center gap-1 mb-2">
          <ArrowLeft size={13} /> 返回学习中心
        </button>
        <h1 className="text-[18px] font-semibold text-n-900 mb-1">{task.title}</h1>
        {task.knowledge_points.length > 0 && (
          <div className="flex flex-wrap gap-1 mb-2">
            {task.knowledge_points.map(kp => (
              <span key={kp} className="text-[10.5px] bg-n-100 text-n-600 rounded px-1.5 py-0.5">{kp}</span>
            ))}
          </div>
        )}

        {/* 进度条 */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-[11.5px] text-n-500 mb-1">
            <span>进度 <span className="font-mono text-n-700">{progress.current_index}/{total}</span></span>
            <span><span className="text-success font-mono">{progress.correct_count}</span> 答对 · 尝试 <span className="font-mono">{progress.attempt_count}</span> 次</span>
          </div>
          <div className="h-2 bg-n-100 rounded-full overflow-hidden">
            <div className="h-full bg-student transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* 已通过 */}
        {progress.status === 'passed' && (
          <div className="bg-success-soft border border-success/30 rounded-xl p-5 text-center mt-4">
            <Trophy size={36} className="mx-auto text-success mb-2" />
            <h2 className="text-[16px] font-semibold text-success mb-1">恭喜通过！</h2>
            <p className="text-[13px] text-n-700">
              练习答对 {progress.correct_count}/{total}，终测得分 <span className="font-mono">{progress.finaltest_score}</span> 分 ≥ 通过线 {task.pass_threshold}%。
            </p>
            <p className="text-[12px] text-n-500 mt-1.5">这些知识点已掌握。</p>
          </div>
        )}

        {/* 练习刚做完，准备终测 */}
        {progress.status === 'done_practice' && (
          <FinaltestEntryCard
            taskId={Number(params.id)}
            passThreshold={task.pass_threshold}
            onPassed={load}
            onFailed={load}
          />
        )}

        {/* 终测未通过 */}
        {progress.status === 'failed_final' && (
          <FailedFinalCard
            taskId={Number(params.id)}
            score={progress.finaltest_score || 0}
            threshold={task.pass_threshold}
            onRetake={load}
          />
        )}

        {/* 当前题 */}
        {item && !feedback && (
          <div className="bg-white border border-n-200 rounded-xl p-4">
            <div className="text-[11.5px] text-n-500 mb-2 inline-flex items-center gap-2">
              <span className="font-mono">第 {progress.current_index + 1}/{total} 题</span>
              {item.knowledge_point ? (
                <span className="bg-student-soft text-student rounded px-1.5 py-0.5 text-[10.5px]">{item.knowledge_point}</span>
              ) : null}
            </div>
            <QuestionText
              text={item.question_text}
              className="block text-[14px] text-n-900 whitespace-pre-wrap break-words leading-relaxed mb-3"
              imgClassName="my-2 max-w-full max-h-[200px] w-auto h-auto rounded border border-n-200 inline-block object-contain"
            />
            {item.options && item.options.length > 0 && (
              <div className="space-y-2 mb-3">
                {item.options.map(opt => (
                  <button
                    key={opt}
                    onClick={() => setAnswer(opt)}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-[13px] transition ${
                      answer === opt
                        ? 'border-student bg-student-soft text-student-fg'
                        : 'border-n-200 hover:border-n-300'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
            <textarea
              value={answer}
              onChange={e => setAnswer(e.target.value)}
              placeholder={item.options ? '或在此填写其他答案' : '请输入答案'}
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-n-200 text-[13.5px] focus:border-student outline-none resize-y"
            />
            {error ? <p className="mt-2 text-[12px] text-danger inline-flex items-center gap-1"><AlertCircle size={11} /> {error}</p> : null}
            <button
              onClick={handleSubmit}
              disabled={submitting}
              className="mt-3 w-full h-11 rounded-xl bg-student text-white text-[15px] font-medium hover:opacity-90 disabled:bg-n-300 inline-flex items-center justify-center gap-1.5"
            >
              {submitting ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
              {submitting ? 'AI 批改中…' : '提交答案'}
            </button>
          </div>
        )}

        {/* 反馈：对/错 + AI 解析 */}
        {item && feedback && (
          <FeedbackCard
            feedback={feedback}
            taskId={Number(params.id)}
            itemIndex={progress.current_index}
            onNext={handleNext}
            onRetry={handleRetry}
          />
        )}
      </div>
    </MobileFrame>
  )
}
