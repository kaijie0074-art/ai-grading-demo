'use client'

import { useState } from 'react'
import {
  CheckCircle2, XCircle, Loader2, AlertCircle, Sparkles, Trophy,
} from 'lucide-react'
import QuestionText from '@/components/ui/QuestionText'
import type { PracticeItem } from './shared'

// ============ 终测入口 ============
// 身份只信 student_session cookie；classId / studentName 不再传给后端
export function FinaltestEntryCard({
  taskId, passThreshold, onPassed, onFailed,
}: {
  taskId: number
  passThreshold: number
  onPassed: () => void
  onFailed: () => void
}) {
  const [started, setStarted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [items, setItems] = useState<PracticeItem[]>([])
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{
    score: number; total: number; correct_count: number; passed: boolean; threshold: number;
    per_question: { no: number; is_correct: boolean; student_answer: string; correct_answer: string }[];
  } | null>(null)

  const start = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/student/practice-tasks/${taskId}/finaltest/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '获取失败')
      setItems(data.items)
      setStarted(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : '获取终测失败')
    } finally {
      setLoading(false)
    }
  }

  const submit = async () => {
    setSubmitting(true)
    setError('')
    try {
      const res = await fetch(`/api/student/practice-tasks/${taskId}/finaltest/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '提交失败')
      setResult(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : '提交失败')
    } finally {
      setSubmitting(false)
    }
  }

  if (result) {
    return (
      <div className={`rounded-xl border p-5 mt-4 ${result.passed ? 'border-success/40 bg-success-soft' : 'border-warning/40 bg-warning-soft'}`}>
        <div className="text-center mb-3">
          {result.passed ? <Trophy size={36} className="mx-auto text-success" /> : <AlertCircle size={36} className="mx-auto text-warning" />}
          <h2 className={`text-[16px] font-semibold mt-2 ${result.passed ? 'text-success' : 'text-warning'}`}>
            {result.passed ? '终测通过！🎉' : '终测未通过'}
          </h2>
          <div className="text-[24px] font-mono font-bold mt-1">
            <span className={result.passed ? 'text-success' : 'text-warning'}>{result.score}</span>
            <span className="text-[14px] text-n-500"> / 100</span>
          </div>
          <p className="text-[12px] text-n-600 mt-1">
            答对 {result.correct_count}/{result.total} 题 · 通过线 {result.threshold} 分
          </p>
        </div>

        <div className="bg-white border border-n-200 rounded-lg p-2.5 mb-3 max-h-64 overflow-y-auto">
          <div className="text-[11.5px] text-n-500 mb-1.5">逐题对照：</div>
          {result.per_question.map(p => (
            <div key={p.no} className="flex items-start gap-2 py-1 text-[12px] border-b border-n-100 last:border-0">
              <span className="font-mono text-n-500 shrink-0 w-6">{p.no}</span>
              {p.is_correct ? <CheckCircle2 size={14} className="text-success shrink-0 mt-0.5" /> : <XCircle size={14} className="text-danger shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <div className="text-n-700">你答：<span className="font-medium">{p.student_answer || '（空）'}</span></div>
                {!p.is_correct ? <div className="text-n-500">正解：{p.correct_answer}</div> : null}
              </div>
            </div>
          ))}
        </div>

        <button
          onClick={() => result.passed ? onPassed() : onFailed()}
          className={`w-full h-10 rounded-lg text-white text-[14px] font-medium hover:opacity-90 ${result.passed ? 'bg-success' : 'bg-warning'}`}
        >
          {result.passed ? '好的，回到学习中心' : '看下一步'}
        </button>
      </div>
    )
  }

  if (!started) {
    return (
      <div className="bg-ai-soft border border-ai/30 rounded-xl p-5 mt-4">
        <div className="flex items-start gap-3 mb-3">
          <div className="w-10 h-10 rounded-lg bg-ai text-white flex items-center justify-center shrink-0">
            <Sparkles size={20} />
          </div>
          <div className="flex-1">
            <h2 className="text-[15px] font-semibold text-n-900">练习完成！准备终测</h2>
            <p className="text-[12.5px] text-n-600 mt-1">
              终测会从题库挑出几道同知识点但不同的题，一次性作答，<span className="text-n-900 font-medium">不能修改</span>。
              得分 ≥ <span className="text-success font-mono">{passThreshold}</span> 分即过关。
            </p>
          </div>
        </div>
        {error ? <p className="text-[12px] text-danger inline-flex items-center gap-1 mb-2"><AlertCircle size={11} /> {error}</p> : null}
        <button
          onClick={start}
          disabled={loading}
          className="w-full h-11 rounded-xl bg-ai text-white text-[15px] font-medium hover:opacity-90 disabled:bg-n-300 inline-flex items-center justify-center gap-1.5"
        >
          {loading ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
          {loading ? '准备中…' : '开始终测'}
        </button>
      </div>
    )
  }

  // 终测题列表（一次性答完提交）
  const answeredCount = Object.values(answers).filter(s => s && s.trim()).length
  return (
    <div className="bg-white border border-n-200 rounded-xl p-4 mt-4 space-y-4">
      <div className="flex items-center justify-between border-b border-n-100 pb-2">
        <h3 className="text-[14px] font-semibold text-n-900 inline-flex items-center gap-1.5">
          <Sparkles size={14} className="text-ai" /> 终测进行中
        </h3>
        <span className="text-[11.5px] text-n-500 tabular">
          已答 <span className="font-mono">{answeredCount}/{items.length}</span>
        </span>
      </div>
      {items.map((it, i) => (
        <div key={i} className="border-b border-n-100 pb-3 last:border-0">
          <div className="text-[11.5px] text-n-500 mb-1.5 inline-flex items-center gap-2">
            <span className="font-mono">第 {i + 1}/{items.length} 题</span>
            {it.knowledge_point ? <span className="bg-student-soft text-student rounded px-1.5 py-0.5 text-[10.5px]">{it.knowledge_point}</span> : null}
          </div>
          <QuestionText
            text={it.question_text}
            className="block text-[13.5px] text-n-900 whitespace-pre-wrap break-words leading-relaxed mb-2"
            imgClassName="my-2 max-w-full max-h-[180px] w-auto h-auto rounded border border-n-200 inline-block object-contain"
          />
          {it.options && it.options.length > 0 && (
            <div className="space-y-1.5 mb-2">
              {it.options.map(opt => (
                <button
                  key={opt}
                  onClick={() => setAnswers(prev => ({ ...prev, [i]: opt }))}
                  className={`w-full text-left px-3 py-1.5 rounded-lg border text-[12.5px] transition ${
                    answers[i] === opt ? 'border-ai bg-ai-soft text-ai' : 'border-n-200 hover:border-n-300'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
          <input
            value={answers[i] || ''}
            onChange={e => setAnswers(prev => ({ ...prev, [i]: e.target.value }))}
            placeholder={it.options ? '或在此填写其他答案' : '请输入答案'}
            className="w-full px-3 py-1.5 rounded-lg border border-n-200 text-[13px] focus:border-ai outline-none"
          />
        </div>
      ))}
      {error ? <p className="text-[12px] text-danger inline-flex items-center gap-1"><AlertCircle size={11} /> {error}</p> : null}
      <button
        onClick={submit}
        disabled={submitting || answeredCount === 0}
        className="w-full h-11 rounded-xl bg-ai text-white text-[15px] font-medium hover:opacity-90 disabled:bg-n-300 inline-flex items-center justify-center gap-1.5"
      >
        {submitting ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
        {submitting ? '提交批改中…' : `提交终测（${answeredCount}/${items.length}）`}
      </button>
      {answeredCount < items.length ? (
        <p className="text-[11px] text-warning text-center">还有 {items.length - answeredCount} 题没作答，提交后空题按错计</p>
      ) : null}
    </div>
  )
}
