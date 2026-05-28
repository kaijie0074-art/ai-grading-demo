'use client'

import type { HomeworkData, Phase } from './shared'

/**
 * Phase: Confirm —— 提交前确认页，展示完成 / 未完成统计与答题情况网格。纯展示。
 */
export function ConfirmPhase({
  hw,
  totalQuestions,
  answeredCount,
  answers,
  setPhase,
  setCurrentIndex,
  handleSubmit,
  submitting,
}: {
  hw: HomeworkData
  totalQuestions: number
  answeredCount: number
  answers: Record<string, string>
  setPhase: (p: Phase) => void
  setCurrentIndex: (i: number) => void
  handleSubmit: () => void
  submitting: boolean
}) {
  const unanswered = totalQuestions - answeredCount
  return (
    <div className="min-h-screen bg-n-50 flex flex-col">
      <header className="bg-white border-b px-4 py-3 text-center">
        <h1 className="text-lg font-bold text-n-900">确认提交</h1>
      </header>
      <div className="flex-1 max-w-md mx-auto px-4 py-8 w-full">
        <div className="bg-white rounded-xl border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4">{hw.title}</h2>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-success-soft rounded-lg">
              <span className="text-n-700">已完成</span>
              <span className="text-2xl font-bold text-success">{answeredCount}</span>
            </div>
            {unanswered > 0 && (
              <div className="flex items-center justify-between p-3 bg-danger-soft rounded-lg">
                <span className="text-n-700">未完成</span>
                <span className="text-2xl font-bold text-danger">{unanswered}</span>
              </div>
            )}
          </div>

          {/* Question grid */}
          <div className="mt-4 pt-4 border-t">
            <p className="text-xs text-n-500 mb-2">答题情况</p>
            <div className="flex flex-wrap gap-2">
              {hw.questions.map((q, i) => {
                const answered = !!answers[String(q.id)]?.trim()
                return (
                  <button
                    key={q.id}
                    onClick={() => { setPhase('answer'); setCurrentIndex(i) }}
                    className={`w-9 h-9 rounded-lg text-sm font-medium transition ${
                      answered
                        ? 'bg-success-soft text-success'
                        : 'bg-danger-soft text-danger'
                    }`}
                  >
                    {i + 1}
                  </button>
                )
              })}
            </div>
          </div>

          {unanswered > 0 && (
            <p className="text-sm text-warning mt-3">还有 {unanswered} 题未作答，确定提交吗？</p>
          )}
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => setPhase('answer')}
            className="flex-1 py-4 border border-n-300 text-n-700 rounded-xl font-medium active:bg-n-50"
          >
            返回修改
          </button>
          <button
            onClick={handleSubmit}
            disabled={submitting}
            className="flex-1 py-4 bg-student text-white rounded-xl font-medium shadow-cta disabled:opacity-50 active:scale-[0.99] transition"
          >
            {submitting ? '提交中...' : '确认提交'}
          </button>
        </div>
      </div>
    </div>
  )
}
