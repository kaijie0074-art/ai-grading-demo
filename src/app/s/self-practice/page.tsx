'use client'

// 学生自主练习：自己挑知识点练，不必等老师派题
import { useState, useEffect, useCallback } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { ArrowLeft, Loader2, Sparkles, CheckCircle2, XCircle, RotateCcw, Target } from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import QuestionText from '@/components/ui/QuestionText'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'

interface SPQuestion {
  id: number
  question_type: string
  question_text: string
  options: string
  standard_answer: string
  acceptable_answers: string
  explanation: string
  knowledge_point: string
}
interface KnowledgeTile {
  point: string
  rate: number
  level: 'mastered' | 'learning' | 'weak'
}

const norm = (s: string) => (s || '').replace(/\s/g, '').toLowerCase()
function isCorrect(q: SPQuestion, ans: string): boolean {
  const a = (ans || '').trim()
  if (!a) return false
  if (q.question_type === 'choice') {
    return a.toUpperCase() === q.standard_answer.trim().toUpperCase()
  }
  const accepted = [q.standard_answer, ...(q.acceptable_answers || '').split('|')].map(norm).filter(Boolean)
  return accepted.includes(norm(a))
}
function parseOptions(s: string): string[] {
  try {
    const a = JSON.parse(s)
    return Array.isArray(a) ? a : []
  } catch {
    return []
  }
}

export default function SelfPracticePage() {
  const router = useRouter()
  const search = useSearchParams()
  const toast = useToast()
  const classId = search.get('classId') || ''
  const studentName = search.get('studentName') || ''
  const initialKp = search.get('kp') || ''

  const [phase, setPhase] = useState<'pick' | 'loading' | 'doing'>(initialKp ? 'loading' : 'pick')
  const [kp, setKp] = useState(initialKp)
  const [questions, setQuestions] = useState<SPQuestion[]>([])
  const [answers, setAnswers] = useState<Record<number, string>>({})
  const [submitted, setSubmitted] = useState(false)

  // 身份只信 student_session cookie；URL 上的 classId/studentName 仅用于导航
  const { data: game } = useApi<{ knowledge_map: KnowledgeTile[] }>(
    classId && studentName ? `/api/student/gamification` : null,
  )

  const generate = useCallback(
    async (point: string) => {
      setPhase('loading')
      setKp(point)
      setQuestions([])
      setAnswers({})
      setSubmitted(false)
      try {
        const res = await apiSend<{ questions: SPQuestion[] }>('/api/student/self-practice', 'POST', {
          knowledge_point: point,
        })
        setQuestions(res.questions)
        setPhase('doing')
      } catch (err) {
        toast(errorMessage(err, '生成练习失败，请重试'), 'error')
        setPhase('pick')
      }
    },
    [toast],
  )

  useEffect(() => {
    if (initialKp) generate(initialKp)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const back = () =>
    router.push(`/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(studentName)}`)

  const score = questions.reduce((n, q) => n + (isCorrect(q, answers[q.id] || '') ? 1 : 0), 0)
  const allAnswered = questions.every(q => (answers[q.id] || '').trim())

  return (
    <MobileFrame>
      <div className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-3 pb-7 rounded-b-3xl">
        <button onClick={back} className="text-[12.5px] text-white/85 inline-flex items-center gap-1 mb-3">
          <ArrowLeft size={13} /> 返回学习中心
        </button>
        <h1 className="text-[22px] font-semibold tracking-tight">自主练习</h1>
        <p className="mt-1 text-[12.5px] text-white/80">
          {phase === 'pick' ? '挑一个知识点，自己练一练' : `知识点：${kp}`}
        </p>
      </div>

      <div className="px-4 pb-10 -mt-3">
        {/* 选知识点 */}
        {phase === 'pick' && (
          <div className="bg-white border border-n-200 rounded-2xl shadow-overlay p-4">
            <div className="text-[13px] font-semibold text-n-900 mb-1">选一个知识点</div>
            <div className="text-[11.5px] text-n-500 mb-3">从你学过的知识点里挑，AI 现出 3 道题给你练。</div>
            {!game || game.knowledge_map.length === 0 ? (
              <div className="py-8 text-center text-[12.5px] text-n-400">
                做几次作业后，这里会出现可以练的知识点。
              </div>
            ) : (
              <div className="space-y-2">
                {game.knowledge_map.map(k => {
                  const tone =
                    k.level === 'mastered'
                      ? 'text-success'
                      : k.level === 'learning'
                        ? 'text-warning'
                        : 'text-danger'
                  return (
                    <button
                      key={k.point}
                      onClick={() => generate(k.point)}
                      className="w-full flex items-center gap-3 p-3 rounded-xl border border-n-200 hover:border-student text-left transition"
                    >
                      <Target size={16} className="text-student shrink-0" />
                      <span className="flex-1 min-w-0 text-[13.5px] text-n-800 truncate">{k.point}</span>
                      <span className={`text-[12px] font-mono tabular ${tone}`}>{k.rate}%</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* 生成中 */}
        {phase === 'loading' && (
          <div className="bg-white border border-n-200 rounded-2xl shadow-overlay p-10 text-center">
            <Loader2 size={26} className="animate-spin text-student mx-auto mb-3" />
            <div className="text-[13.5px] text-n-700">AI 正在为「{kp}」出题…</div>
            <div className="text-[11.5px] text-n-400 mt-1">通常需要 10~20 秒</div>
          </div>
        )}

        {/* 答题 */}
        {phase === 'doing' && (
          <div className="space-y-3">
            {submitted && (
              <div className="bg-white border border-n-200 rounded-2xl p-4 text-center">
                <div className="text-[13px] text-n-500">本次练习</div>
                <div className="text-[28px] font-mono font-semibold text-student leading-tight">
                  {score}
                  <span className="text-[15px] text-n-400"> / {questions.length}</span>
                </div>
                <div className="text-[12px] text-n-500 mt-0.5">
                  {score === questions.length ? '全对，掌握得很好！' : '看看下面的解析，再练一次会更稳。'}
                </div>
              </div>
            )}

            {questions.map((q, idx) => {
              const opts = parseOptions(q.options)
              const ans = answers[q.id] || ''
              const correct = isCorrect(q, ans)
              const label = idx === 0 ? '基础题' : idx === 1 ? '变式题' : '检测题'
              return (
                <div key={q.id} className="bg-white border border-n-200 rounded-2xl p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-[11px] bg-student-soft text-student rounded px-1.5 py-0.5">{label}</span>
                    {submitted && (
                      <span
                        className={`text-[11.5px] inline-flex items-center gap-1 ${
                          correct ? 'text-success' : 'text-danger'
                        }`}
                      >
                        {correct ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        {correct ? '答对' : '答错'}
                      </span>
                    )}
                  </div>
                  <QuestionText
                    text={q.question_text}
                    className="block text-[14px] text-n-900 leading-relaxed mb-3 whitespace-pre-wrap break-words"
                    imgClassName="my-2 max-w-full max-h-[200px] rounded border border-n-200 inline-block object-contain"
                  />

                  {q.question_type === 'choice' && opts.length > 0 ? (
                    <div className="space-y-1.5">
                      {opts.map((opt, oi) => {
                        const letter = String.fromCharCode(65 + oi)
                        const picked = ans.toUpperCase() === letter
                        const isStd = q.standard_answer.trim().toUpperCase() === letter
                        let cls = 'border-n-200'
                        if (!submitted && picked) cls = 'border-student bg-student-soft'
                        if (submitted && isStd) cls = 'border-success bg-success-soft'
                        if (submitted && picked && !isStd) cls = 'border-danger bg-danger-soft'
                        return (
                          <button
                            key={oi}
                            disabled={submitted}
                            onClick={() => setAnswers(p => ({ ...p, [q.id]: letter }))}
                            className={`w-full text-left px-3 py-2 rounded-lg border text-[13px] transition ${cls}`}
                          >
                            {opt.replace(/^[A-Z][.、．)）]\s*/, `${letter}. `)}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={ans}
                      disabled={submitted}
                      onChange={e => setAnswers(p => ({ ...p, [q.id]: e.target.value }))}
                      placeholder="请输入答案"
                      className="w-full px-3 py-2 rounded-lg border border-n-200 text-[13.5px] outline-none focus:border-student disabled:bg-n-50"
                    />
                  )}

                  {submitted && (
                    <div className="mt-2.5 bg-n-50 rounded-lg p-2.5 text-[12.5px] text-n-700 leading-relaxed">
                      <span className="text-success font-medium">正确答案：{q.standard_answer}</span>
                      {q.explanation ? <p className="text-n-600 mt-1">解析：{q.explanation}</p> : null}
                    </div>
                  )}
                </div>
              )
            })}

            {!submitted ? (
              <button
                onClick={() => {
                  if (!allAnswered) {
                    toast('还有题目没作答', 'error')
                    return
                  }
                  setSubmitted(true)
                }}
                className="w-full h-12 rounded-xl bg-student text-white text-[15px] font-medium shadow-cta active:scale-[0.99] transition"
              >
                提交练习
              </button>
            ) : (
              <div className="flex gap-2.5">
                <button
                  onClick={() => generate(kp)}
                  className="flex-1 h-11 rounded-xl bg-student text-white text-[13.5px] font-medium inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw size={15} /> 再练一组
                </button>
                <button
                  onClick={() => {
                    setPhase('pick')
                    setQuestions([])
                  }}
                  className="flex-1 h-11 rounded-xl border border-n-200 text-n-600 text-[13.5px] inline-flex items-center justify-center gap-1.5"
                >
                  <Sparkles size={15} /> 换知识点
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </MobileFrame>
  )
}
