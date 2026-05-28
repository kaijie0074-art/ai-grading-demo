'use client'

import { QuestionText } from '@/components/ui'
import { parsedOptions } from './shared'
import type { HomeworkData, Question, Phase } from './shared'

/**
 * Phase: Answer —— 逐题作答，含进度条、题号导航、上一题 / 下一题 / 提交。
 * 纯展示，所有 state 读写通过 props。
 */
export function AnswerPhase({
  hw,
  currentQuestion,
  currentIndex,
  setCurrentIndex,
  totalQuestions,
  answeredCount,
  answers,
  handleSelectAnswer,
  handleNext,
  handlePrev,
  setPhase,
}: {
  hw: HomeworkData
  currentQuestion: Question
  currentIndex: number
  setCurrentIndex: (i: number) => void
  totalQuestions: number
  answeredCount: number
  answers: Record<string, string>
  handleSelectAnswer: (questionId: number, value: string) => void
  handleNext: () => void
  handlePrev: () => void
  setPhase: (p: Phase) => void
}) {
  const opts = parsedOptions(currentQuestion.options)
  const currentAnswer = answers[String(currentQuestion.id)] || ''
  const progress = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0

  return (
    <div className="min-h-screen bg-n-50 flex flex-col">
      <header className="bg-white border-b px-4 py-3 flex items-center justify-between">
        <span className="text-sm text-n-500">{hw.title}</span>
        <span className="text-sm font-medium text-n-700">{currentIndex + 1} / {totalQuestions}</span>
      </header>

      {/* Progress bar + question dots */}
      <div className="bg-white px-4 pb-3">
        <div className="h-1.5 bg-n-100 rounded-full overflow-hidden mb-2">
          <div className="h-full bg-student rounded-full transition-all duration-300" style={{ width: `${progress}%` }}></div>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5 flex-wrap">
            {hw.questions.map((q, i) => {
              const answered = !!answers[String(q.id)]?.trim()
              const isCurrent = i === currentIndex
              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIndex(i)}
                  className={`w-7 h-7 rounded-full text-xs font-mono tabular font-medium transition ${
                    isCurrent
                      ? 'bg-student text-white ring-2 ring-student/30'
                      : answered
                      ? 'bg-student-soft text-student-fg'
                      : 'bg-n-100 text-n-400'
                  }`}
                >
                  {i + 1}
                </button>
              )
            })}
          </div>
          <span className="text-xs text-n-400 ml-2 flex-shrink-0">{answeredCount}/{totalQuestions}</span>
        </div>
      </div>

      <div className="flex-1 px-4 py-4">
        <div className="bg-white rounded-xl border border-n-200 p-5 mb-4">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-info-soft text-info rounded-full text-xs font-medium">
              {currentQuestion.question_type === 'choice' ? '选择题' : '填空题'}
            </span>
            <span className="text-xs text-n-400">{currentQuestion.score} 分</span>
            {currentQuestion.knowledge_point && (
              <span className="px-2 py-0.5 bg-n-100 text-n-500 rounded-full text-xs">{currentQuestion.knowledge_point}</span>
            )}
          </div>
          <div className="text-n-900 text-base leading-relaxed mb-4">
            <QuestionText text={currentQuestion.question_text} imgClassName="my-2 max-w-[280px] max-h-[200px] rounded border border-n-200 block object-contain" />
          </div>

          {currentQuestion.question_type === 'choice' ? (
            <div className="space-y-2.5">
              {opts.map((opt, i) => {
                const letter = String.fromCharCode(65 + i)
                const selected = currentAnswer === letter
                return (
                  <button
                    key={i}
                    onClick={() => handleSelectAnswer(currentQuestion.id, letter)}
                    className={`w-full text-left px-4 py-3.5 rounded-xl border-2 transition flex items-center gap-3 ${
                      selected
                        ? 'border-student bg-student-soft text-student-fg shadow-sm'
                        : 'border-n-200 hover:border-n-300 text-n-700 active:bg-n-50'
                    }`}
                  >
                    <span className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-mono tabular font-bold flex-shrink-0 ${
                      selected ? 'bg-student text-white' : 'bg-n-100 text-n-500'
                    }`}>
                      {letter}
                    </span>
                    <span className="text-sm leading-relaxed">
                      <QuestionText text={opt.replace(/^[A-D][.、．]\s*/, '')} imgClassName="my-1 max-w-[200px] max-h-[120px] rounded border border-n-200 inline-block object-contain" />
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <input
              type="text"
              value={currentAnswer}
              onChange={e => handleSelectAnswer(currentQuestion.id, e.target.value)}
              onKeyDown={e => {
                // P4-A: 填空题 Enter 快捷键。非最后一题 → 下一题；最后一题 → 进入确认页（统一走 confirm 防误提交）
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                e.preventDefault()
                if (!currentAnswer.trim()) return
                if (currentIndex < totalQuestions - 1) {
                  handleNext()
                } else {
                  setPhase('confirm')
                }
              }}
              placeholder="请输入最终答案（按 Enter 进入下一题）"
              className="w-full px-4 py-4 border border-n-200 rounded-xl text-base bg-n-50 outline-none focus:border-student focus:bg-white transition"
            />
          )}
        </div>
      </div>

      {/* Navigation */}
      <div className="bg-white border-t px-4 py-3 flex gap-3">
        <button
          onClick={handlePrev}
          disabled={currentIndex === 0}
          className="flex-1 py-3 border border-n-300 text-n-700 rounded-lg font-medium disabled:opacity-40 active:bg-n-50"
        >
          上一题
        </button>
        {currentIndex < totalQuestions - 1 ? (
          <button
            onClick={handleNext}
            className="flex-1 py-3 bg-student text-white rounded-lg font-medium active:scale-[0.99] transition"
          >
            下一题
          </button>
        ) : (
          <button
            onClick={() => setPhase('confirm')}
            className="flex-1 py-3 bg-warning text-white rounded-lg font-medium active:scale-[0.99] transition"
          >
            提交答卷
          </button>
        )}
      </div>
    </div>
  )
}
