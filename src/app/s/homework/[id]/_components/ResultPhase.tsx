'use client'

import { WrongQuestionCard } from './WrongQuestionCard'
import type { HomeworkData, SubmitResult, WrongAnalysis, PracticeQuestion, PracticeResult } from './shared'

/**
 * Phase: Result —— 答题结果页：分数卡 + 快捷操作 + 错题解析（逐题卡片）+ 答对题目摘要。
 * 状态机仍在 page.tsx，本组件只负责组装展示。
 */
export function ResultPhase({
  hw,
  result,
  studentName,
  viewStudent,
  analyses,
  practices,
  practiceResults,
  analysisLoading,
  showAnalysis,
  practiceLoading,
  showPractice,
  practiceAnswers,
  practiceSubmitting,
  handleLoadAnalysis,
  handleGeneratePractice,
  handleSubmitPractice,
  setPracticeAnswers,
}: {
  hw: HomeworkData
  result: SubmitResult
  studentName: string
  viewStudent: string | null
  analyses: Record<number, WrongAnalysis>
  practices: Record<number, PracticeQuestion[] | null>
  practiceResults: Record<number, PracticeResult | null>
  analysisLoading: Record<number, boolean>
  showAnalysis: Record<number, boolean>
  practiceLoading: Record<number, boolean>
  showPractice: Record<number, boolean>
  practiceAnswers: Record<number, string[]>
  practiceSubmitting: Record<number, boolean>
  handleLoadAnalysis: (answerId: number) => void
  handleGeneratePractice: (answerId: number) => void
  handleSubmitPractice: (answerId: number) => void
  setPracticeAnswers: React.Dispatch<React.SetStateAction<Record<number, string[]>>>
}) {
  const correctCount = result.details.filter(d => d.is_correct).length
  const wrongCount = result.details.length - correctCount
  const wrongDetails = result.details.filter(d => !d.is_correct)
  const allCorrect = wrongCount === 0

  return (
    <div className="min-h-screen bg-n-50">
      <header className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-5 pb-8 rounded-b-3xl text-center">
        <div className="text-[12px] text-white/75">答题结果</div>
        <h1 className="mt-1 text-[20px] font-semibold tracking-tight">{hw.title}</h1>
        <div className="mt-1 text-[12.5px] text-white/80">{studentName}</div>
      </header>
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-4 -mt-4">
        {/* Result card */}
        <div className="bg-white rounded-xl border border-n-200 p-6 text-center shadow-overlay">
          <div className="flex justify-center gap-8">
            <div>
              <p className="text-[40px] font-mono tabular font-semibold text-success leading-none">{correctCount}</p>
              <p className="text-[12px] text-n-500 mt-1.5">答对</p>
            </div>
            <div className="w-px bg-n-200"></div>
            <div>
              <p className="text-[40px] font-mono tabular font-semibold text-danger leading-none">{wrongCount}</p>
              <p className="text-[12px] text-n-500 mt-1.5">答错</p>
            </div>
          </div>
          {allCorrect && (
            <div className="mt-5 p-3 bg-success-soft rounded-lg">
              <p className="text-success font-medium text-[13px]">全部答对，太棒了！</p>
            </div>
          )}
        </div>

        {/* Quick actions */}
        <div className={viewStudent ? '' : 'grid grid-cols-2 gap-3'}>
          {viewStudent ? (
            <button
              onClick={() => window.history.back()}
              className="w-full py-3 bg-success text-white rounded-xl text-sm font-medium hover:opacity-90 active:opacity-95 transition"
            >
              返回
            </button>
          ) : (
            <>
              <button
                onClick={() => {
                  localStorage.removeItem('student_class_id')
                  localStorage.removeItem('student_name')
                  window.location.href = '/s'
                }}
                className="py-3 border border-n-200 text-n-700 rounded-xl text-sm font-medium hover:bg-n-50 active:bg-n-100 transition"
              >
                返回首页
              </button>
              <button
                onClick={() => {
                  const classId = localStorage.getItem('student_class_id')
                  const name = localStorage.getItem('student_name')
                  if (classId && name) {
                    window.location.href = `/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(name)}`
                  } else {
                    window.location.href = '/s'
                  }
                }}
                className="py-3 bg-student text-white rounded-xl text-sm font-medium shadow-cta active:scale-[0.99] transition"
              >
                返回学习中心
              </button>
            </>
          )}
        </div>

        {/* Wrong answers */}
        {wrongDetails.length > 0 && (
          <div>
            <h2 className="text-base font-bold text-n-900 mb-3">错题解析</h2>
            <div className="space-y-3">
              {wrongDetails.map(detail => {
                const q = hw.questions.find(q => q.id === detail.question_id)
                if (!q) return null
                const answerId = result.answer_id_map[q.id] || detail.question_id
                const analysis = analyses[answerId]
                const practice = practices[answerId]
                const practiceResult = practiceResults[answerId]

                return (
                  <WrongQuestionCard
                    key={q.id}
                    q={q}
                    detail={detail}
                    answerId={answerId}
                    analysis={analysis}
                    practice={practice}
                    practiceResult={practiceResult}
                    analysisLoading={analysisLoading}
                    showAnalysis={showAnalysis}
                    practiceLoading={practiceLoading}
                    showPractice={showPractice}
                    practiceAnswers={practiceAnswers}
                    practiceSubmitting={practiceSubmitting}
                    handleLoadAnalysis={handleLoadAnalysis}
                    handleGeneratePractice={handleGeneratePractice}
                    handleSubmitPractice={handleSubmitPractice}
                    setPracticeAnswers={setPracticeAnswers}
                  />
                )
              })}
            </div>
          </div>
        )}

        {/* Correct answers summary */}
        {correctCount > 0 && (
          <div>
            <h2 className="text-base font-bold text-n-900 mb-3">答对的题目</h2>
            <div className="space-y-2">
              {result.details.filter(d => d.is_correct).map(detail => {
                const q = hw.questions.find(q => q.id === detail.question_id)
                if (!q) return null
                // 预览只展示纯文字（剥掉占位符/markdown 图片），避免长 URL 撑爆卡片
                const preview = (q.question_text || '')
                  .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
                  .replace(/\[图片\d+\]/g, '')
                  .replace(/\[公式\d*\]/g, '')
                  .trim()
                return (
                  <div key={q.id} className="bg-white rounded-lg p-3 border-l-4 border-success/60">
                    <p className="text-sm"><span className="text-success font-medium">第 {q.order_index + 1} 题</span> · {preview.slice(0, 50)}{preview.length > 50 ? '...' : ''}</p>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
