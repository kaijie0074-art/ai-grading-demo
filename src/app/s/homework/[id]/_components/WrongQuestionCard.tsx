'use client'

import { Lightbulb, Loader2 } from 'lucide-react'
import { AIBlock, QuestionText } from '@/components/ui'
import { WrongAnalysisChat } from './WrongAnalysisChat'
import { parsedOptions, getMasteryMessage } from './shared'
import type { Question, WrongAnalysis, PracticeQuestion, PracticeResult } from './shared'

/** result phase 错题解析里的单题卡片：原题回放 + AI 详细分析 + 同类练习。纯展示。 */
export function WrongQuestionCard({
  q,
  detail,
  answerId,
  analysis,
  practice,
  practiceResult,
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
  q: Question
  detail: {
    question_id: number
    student_answer: string
    is_correct: boolean
    score: number
    standard_answer: string
    knowledge_point: string
  }
  answerId: number
  analysis: WrongAnalysis | undefined
  practice: PracticeQuestion[] | null | undefined
  practiceResult: PracticeResult | null | undefined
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
  const opts = parsedOptions(q.options)

  return (
    <div className="bg-white rounded-xl border border-n-200 overflow-hidden">
      <div className="p-4 border-l-4 border-danger/60">
        <p className="text-sm font-medium text-n-900 mb-1">第 {q.order_index + 1} 题</p>
        <div className="text-sm text-n-800 mb-2">
          <QuestionText text={q.question_text} imgClassName="my-2 max-w-[280px] max-h-[200px] rounded border border-n-200 block object-contain" />
        </div>
        {q.question_type === 'choice' && (
          // P5-A: 选项前加 A./B./C./D. 前缀；学生选项 danger 边框 + "你选的"，正确选项 success 边框 + "正确答案"
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-2 text-xs">
            {opts.map((opt, i) => {
              const letter = String.fromCharCode(65 + i)
              const cleanText = opt.replace(/^[A-Z][.、．)）]\s*/, '')
              const isStudent = detail.student_answer === letter
              const isCorrect = detail.standard_answer === letter
              const cls = isCorrect
                ? 'border-success bg-success-soft text-success'
                : isStudent
                  ? 'border-danger bg-danger-soft text-danger'
                  : 'border-n-200 text-n-600'
              return (
                <div
                  key={i}
                  className={`flex items-center justify-between gap-2 border rounded px-2 py-1 ${cls}`}
                >
                  <span>
                    <span className="font-medium">{letter}.</span>{' '}
                    <QuestionText text={cleanText} imgClassName="my-1 max-w-[200px] max-h-[120px] rounded border border-n-200 inline-block object-contain" />
                  </span>
                  {isCorrect && <span className="text-[10px] text-success font-medium shrink-0">正确答案</span>}
                  {isStudent && !isCorrect && <span className="text-[10px] text-danger font-medium shrink-0">你选的</span>}
                </div>
              )
            })}
          </div>
        )}
        <div className="text-sm space-y-0.5">
          <p>你的答案：<span className="text-danger">{detail.student_answer || '未作答'}</span></p>
          <p>正确答案：<span className="text-success">{detail.standard_answer}</span></p>
        </div>

        {/* item 12: 交卷后即时呈现「为什么错」——老师解析无需 AI、直接展开；没有则提示下方 AI 分析 */}
        <div className="mt-2.5 bg-warning-soft/50 border border-warning/25 rounded-lg p-2.5">
          <div className="text-[12px] font-semibold text-warning inline-flex items-center gap-1 mb-0.5">
            <Lightbulb size={12} /> 为什么错
          </div>
          {q.explanation ? (
            <p className="text-[12.5px] text-n-700 leading-relaxed whitespace-pre-wrap">{q.explanation}</p>
          ) : (
            <p className="text-[12px] text-n-500 leading-relaxed">
              这道题对照上方「你的答案 / 正确答案」先自查；下方 AI 详细分析会进一步说明错因。
            </p>
          )}
        </div>
      </div>

      {/* Action buttons */}
      <div className="border-t bg-n-50 px-4 py-3 space-y-3">
        <div className="flex gap-2">
          <button
            onClick={() => handleLoadAnalysis(answerId)}
            disabled={analysisLoading[answerId]}
            className="flex-1 px-3 py-2 bg-student text-white rounded-lg text-sm hover:opacity-90 disabled:opacity-50"
          >
            {analysisLoading[answerId] ? '生成中...' : analysis ? (showAnalysis[answerId] ? '收起分析' : '查看分析') : '查看详细分析'}
          </button>
          <button
            onClick={() => handleGeneratePractice(answerId)}
            disabled={practiceLoading[answerId]}
            className="flex-1 px-3 py-2 bg-ai text-white rounded-lg text-sm hover:opacity-90 disabled:opacity-50"
          >
            {practiceLoading[answerId] ? '生成中...' : practice ? (showPractice[answerId] ? '收起练习' : '查看练习') : '同类练习'}
          </button>
        </div>

        {/* item 12: AI 详细分析加载中——让学生知道「为什么错」的深入分析正在路上 */}
        {analysisLoading[answerId] && !analysis && (
          <div className="text-[12px] text-n-500 inline-flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin" /> AI 正在分析这道题为什么错…
          </div>
        )}

        {/* Analysis display */}
        {analysis && showAnalysis[answerId] && (
          <>
            <div className="bg-info-soft rounded-lg p-3 text-sm space-y-2">
              {analysis.test_point && <div><span className="font-medium text-info">考点：</span><span className="text-n-700">{analysis.test_point}</span></div>}
              {analysis.correct_thinking && <div><span className="font-medium text-info">正确思路：</span><span className="text-n-700">{analysis.correct_thinking}</span></div>}
              {analysis.mistake_reason && <div><span className="font-medium text-info">我的问题：</span><span className="text-n-700">{analysis.mistake_reason}</span></div>}
              {analysis.problem_reflected && <div><span className="font-medium text-info">反映的问题：</span><span className="text-n-700">{analysis.problem_reflected}</span></div>}
              {analysis.study_suggestion && <div><span className="font-medium text-info">学习建议：</span><span className="text-n-700">{analysis.study_suggestion}</span></div>}
              {analysis.student_message && <div className="pt-1 border-t border-info/30"><span className="text-info italic">{analysis.student_message}</span></div>}
            </div>
            {/* Feature ②：错题 AI 多轮答疑 */}
            <WrongAnalysisChat answerId={answerId} />
          </>
        )}

        {/* Practice display */}
        {practice && showPractice[answerId] && (
          <AIBlock title="同类练习" subtitle="AI 根据错题生成的基础题 / 变式题 / 检测题">
          <div className="space-y-3">
            {practice.map((pq, pi) => {
              const pOpts = parsedOptions(pq.options)
              return (
                <div key={pq.id} className="bg-white rounded-lg p-3 text-sm">
                  <p className="text-xs text-ai-fg mb-1">
                    {pi === 0 ? '基础同类' : pi === 1 ? '变式题' : '检测题'}
                  </p>
                  <div className="text-n-800 mb-2">
                    <QuestionText text={pq.question_text} imgClassName="my-2 max-w-[280px] max-h-[200px] rounded border border-n-200 block object-contain" />
                  </div>
                  {pq.question_type === 'choice' ? (
                    <div className="space-y-1 mb-2">
                      {pOpts.map((opt, oi) => {
                        const letter = String.fromCharCode(65 + oi)
                        const selected = (practiceAnswers[answerId]?.[pi] || '') === letter
                        return (
                          <button
                            key={oi}
                            onClick={() => {
                              const newAns = [...(practiceAnswers[answerId] || ['', '', ''])]
                              newAns[pi] = letter
                              setPracticeAnswers(prev => ({ ...prev, [answerId]: newAns }))
                            }}
                            className={`w-full text-left px-3 py-2 rounded border text-xs ${selected ? 'border-ai bg-ai-soft' : 'border-n-200'}`}
                          >
                            {letter}. {opt.replace(/^[A-D][.、．]\s*/, '')}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={practiceAnswers[answerId]?.[pi] || ''}
                      onChange={e => {
                        const newAns = [...(practiceAnswers[answerId] || ['', '', ''])]
                        newAns[pi] = e.target.value
                        setPracticeAnswers(prev => ({ ...prev, [answerId]: newAns }))
                      }}
                      placeholder="输入答案"
                      className="w-full px-3 py-2 border rounded text-sm mb-2"
                    />
                  )}

                  {/* Practice result for this question */}
                  {practiceResult && practiceResult.details[pi] && (
                    <div className={`text-xs p-2 rounded ${practiceResult.details[pi].is_correct ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                      {practiceResult.details[pi].is_correct ? '回答正确！' : `回答错误，正确答案：${practiceResult.details[pi].standard_answer}`}
                      {practiceResult.details[pi].explanation && <p className="text-n-600 mt-1">解析：{practiceResult.details[pi].explanation}</p>}
                    </div>
                  )}
                </div>
              )
            })}

            {!practiceResult ? (
              <button
                onClick={() => handleSubmitPractice(answerId)}
                disabled={practiceSubmitting[answerId]}
                className="w-full py-2 bg-ai text-white rounded-lg text-sm hover:opacity-90 disabled:opacity-50"
              >
                {practiceSubmitting[answerId] ? '提交中...' : '提交练习'}
              </button>
            ) : (
              <div className={`p-3 rounded-lg text-center ${getMasteryMessage(practiceResult.correct_count, practiceResult.total_count).bg}`}>
                <p className={`font-medium ${getMasteryMessage(practiceResult.correct_count, practiceResult.total_count).color}`}>
                  {getMasteryMessage(practiceResult.correct_count, practiceResult.total_count).text}
                </p>
                <p className="text-xs text-n-500 mt-1">答对 {practiceResult.correct_count}/{practiceResult.total_count}</p>
              </div>
            )}
          </div>
          </AIBlock>
        )}
      </div>
    </div>
  )
}
