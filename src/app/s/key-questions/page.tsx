'use client'

/**
 * 学生端：老师重点关注题
 * 数据源：本班所有 lesson_preps 里 is_key=true 的题
 * 只读列表 + 答案 + 解析 + 同类题，方便学生在课前 / 课后复习老师重点提示
 */

import { useState } from 'react'
import Link from 'next/link'
import { ArrowLeft, ChevronDown, ChevronUp, Star, AlertCircle, Loader2 } from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import QuestionText from '@/components/ui/QuestionText'
import { useApi } from '@/hooks/useApi'

interface SimilarQuestion {
  question_text: string
  options: string[]
  standard_answer: string
  explanation?: string
  question_type?: string
}

interface KeyQuestion {
  lesson_prep_id: number
  lesson_prep_title: string
  paper_subject: string
  item_index: number
  question_text: string
  standard_answer: string
  knowledge_point: string
  difficulty: number
  teaching_focus: string
  common_mistakes: string[]
  suggested_approach: string
  has_deep_analysis: boolean
  deep_analysis: string
  similar_count: number
  similar_questions: SimilarQuestion[]
}

interface ApiData {
  total: number
  questions: KeyQuestion[]
  message?: string
}

export default function KeyQuestionsPage() {
  const { data, loading, error } = useApi<ApiData>('/api/student/teacher-key-questions')
  const [openIdx, setOpenIdx] = useState<Record<string, boolean>>({})
  const [showSimilar, setShowSimilar] = useState<Record<string, boolean>>({})

  if (loading) {
    return (
      <MobileFrame>
        <div className="min-h-[60vh] flex items-center justify-center text-n-500">
          <Loader2 size={20} className="animate-spin mr-2" /> 加载中…
        </div>
      </MobileFrame>
    )
  }
  if (error) {
    return (
      <MobileFrame>
        <div className="m-4 p-4 rounded-lg bg-danger-soft text-danger text-sm inline-flex items-start gap-2">
          <AlertCircle size={16} /> {error}
        </div>
      </MobileFrame>
    )
  }
  const list = data?.questions || []

  return (
    <MobileFrame>
      <div className="px-4 pt-4 pb-20">
        {/* Header */}
        <Link href="/s/dashboard" className="inline-flex items-center gap-1 text-[12.5px] text-n-500 hover:text-n-800 mb-3">
          <ArrowLeft size={14} /> 返回学习中心
        </Link>
        <div className="flex items-center gap-2 mb-1">
          <Star size={18} className="text-warning fill-warning" />
          <h1 className="text-xl font-bold text-n-900">老师重点关注</h1>
        </div>
        <p className="text-[12.5px] text-n-500 mb-4">
          老师在备课时标的重点题，建议你重点复习。下面有答案和解析，可以对照检查。
        </p>

        {list.length === 0 ? (
          <div className="bg-white border border-n-200 rounded-lg p-8 text-center">
            <Star size={28} className="mx-auto text-n-300 mb-2" />
            <div className="text-[13px] text-n-500">老师暂时还没标记重点题</div>
            {data?.message && <div className="text-[11.5px] text-n-400 mt-2">{data.message}</div>}
          </div>
        ) : (
          <>
            <div className="bg-warning-soft border border-warning/30 rounded-lg px-3 py-2 mb-3 text-[12.5px] text-warning">
              📌 共 {list.length} 道重点题（来自 {new Set(list.map(q => q.lesson_prep_id)).size} 份备课材料）
            </div>
            <div className="space-y-3">
              {list.map((q, i) => {
                const key = `${q.lesson_prep_id}-${q.item_index}`
                const isOpen = openIdx[key] !== false  // 默认展开
                const isSimilarOpen = !!showSimilar[key]
                return (
                  <div key={key} className="bg-white border border-n-200 rounded-lg overflow-hidden">
                    <button
                      onClick={() => setOpenIdx(prev => ({ ...prev, [key]: !isOpen }))}
                      className="w-full px-3 py-2.5 flex items-start gap-2 hover:bg-n-50 text-left"
                    >
                      <span className="shrink-0 mt-0.5 w-6 h-6 rounded bg-warning-soft text-warning text-[12px] font-bold inline-flex items-center justify-center">{i + 1}</span>
                      <div className="min-w-0 flex-1">
                        <QuestionText
                          text={q.question_text}
                          className="block text-[13px] text-n-900 whitespace-pre-wrap break-words leading-relaxed"
                          imgClassName="my-1.5 max-w-full max-h-[280px] w-auto h-auto rounded border border-n-200 object-contain"
                        />
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-n-500">
                          {q.knowledge_point && (
                            <span className="inline-flex items-center px-1.5 h-4 rounded-full bg-teacher-soft text-teacher">{q.knowledge_point}</span>
                          )}
                          <span className="text-warning">{'★'.repeat(Math.max(1, Math.min(5, q.difficulty)))}{'☆'.repeat(5 - Math.max(1, Math.min(5, q.difficulty)))}</span>
                          {q.similar_count > 0 && (
                            <span className="text-ai">📚 {q.similar_count} 道同类题</span>
                          )}
                        </div>
                      </div>
                      {isOpen ? <ChevronUp size={16} className="shrink-0 mt-1 text-n-400" /> : <ChevronDown size={16} className="shrink-0 mt-1 text-n-400" />}
                    </button>

                    {isOpen && (
                      <div className="border-t border-n-100 bg-n-50/50 px-3 py-2.5 space-y-2">
                        {/* 答案 */}
                        {q.standard_answer ? (
                          <div className="rounded-md border border-success/30 bg-success-soft px-2.5 py-1.5">
                            <div className="text-[11px] font-medium text-success mb-0.5">答案</div>
                            <div className="text-[13px] text-n-800 font-medium">{q.standard_answer}</div>
                          </div>
                        ) : (
                          <div className="text-[11.5px] text-n-400 italic">（老师还没标答案）</div>
                        )}

                        {/* 老师建议讲解思路 */}
                        {q.suggested_approach && (
                          <div>
                            <div className="text-[11px] font-medium text-teacher mb-0.5">💡 解题思路</div>
                            <div className="text-[12.5px] text-n-700 leading-relaxed">{q.suggested_approach}</div>
                          </div>
                        )}

                        {/* 学生易错点 */}
                        {q.common_mistakes.length > 0 && (
                          <div>
                            <div className="text-[11px] font-medium text-danger mb-0.5">⚠️ 易错点</div>
                            <ul className="text-[12px] text-n-700 leading-relaxed space-y-0.5">
                              {q.common_mistakes.map((m, mi) => (
                                <li key={mi} className="flex gap-1.5"><span className="text-danger/60 shrink-0">·</span><span>{m}</span></li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {/* AI 深度解析（如有） */}
                        {q.has_deep_analysis && q.deep_analysis && (
                          <div className="rounded-md border border-ai/30 bg-ai-soft px-2.5 py-1.5">
                            <div className="text-[11px] font-medium text-ai mb-0.5">✨ AI 解析</div>
                            <div className="text-[12px] text-n-800 leading-relaxed whitespace-pre-wrap">{q.deep_analysis}</div>
                          </div>
                        )}

                        {/* 同类题 */}
                        {q.similar_count > 0 && (
                          <div>
                            <button
                              onClick={() => setShowSimilar(prev => ({ ...prev, [key]: !isSimilarOpen }))}
                              className="text-[12px] text-ai hover:underline inline-flex items-center gap-1"
                            >
                              {isSimilarOpen ? '收起' : '展开'} {q.similar_count} 道同类题
                              {isSimilarOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                            </button>
                            {isSimilarOpen && (
                              <ol className="mt-1.5 space-y-2">
                                {q.similar_questions.map((sq, si) => (
                                  <li key={si} className="rounded-md border border-ai/20 bg-ai-soft/40 px-2.5 py-1.5">
                                    <div className="text-[12.5px] text-n-900 font-medium leading-relaxed">{si + 1}. {sq.question_text}</div>
                                    {sq.question_type === 'choice' && sq.options.length > 0 && (
                                      <div className="mt-1 space-y-0.5">
                                        {sq.options.map((opt, oi) => {
                                          const cleaned = opt.replace(/^\s*[A-Da-d][.．、:：)）]\s*/, '')
                                          return <div key={oi} className="text-[12px] text-n-700">{String.fromCharCode(65 + oi)}. {cleaned}</div>
                                        })}
                                      </div>
                                    )}
                                    <div className="mt-1 text-[11.5px] text-n-500">
                                      答案：<span className="text-n-800 font-medium">{sq.standard_answer}</span>
                                    </div>
                                    {sq.explanation && (
                                      <div className="mt-1 text-[11.5px] text-n-600 leading-relaxed">解析：{sq.explanation}</div>
                                    )}
                                  </li>
                                ))}
                              </ol>
                            )}
                          </div>
                        )}

                        <div className="text-[10.5px] text-n-400 pt-1 border-t border-n-100">
                          来自：{q.lesson_prep_title}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </MobileFrame>
  )
}
