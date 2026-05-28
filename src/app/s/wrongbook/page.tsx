'use client'

import { useState, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { Loader2, Sparkles } from 'lucide-react'
import { AIBlock, AISection, QuestionText, useToast } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

// ── 错题 AI 多轮答疑（Feature ②）─────────────────────────────
// 与 /s/homework/[id] 同款 chat 子组件，inline 于本文件以避免额外组件文件膨胀。
// 首次展开时拉历史并缓存到本组件 state；发送新问题后增量追加。
interface ChatMessage {
  id: number
  role: string
  content: string
  created_at?: string
}

function WrongAnalysisChat({ answerId }: { answerId: number }) {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  // 首次展开时拉历史：未展开时 url 传 null 跳过
  const {
    data: chatData,
    loading: loadingHistory,
    setData: setChatData,
  } = useApi<{ messages: ChatMessage[] }>(
    open ? `/api/student/wrong-analysis/chat?answer_id=${answerId}` : null,
  )
  const messages = chatData?.messages || []

  const send = async () => {
    const q = input.trim()
    if (!q || sending) return
    if (q.length > 1000) { setError('单条问题不能超过 1000 字'); return }
    setSending(true)
    setError('')
    try {
      const data = await apiSend<{ user_message: ChatMessage; assistant_message: ChatMessage }>(
        '/api/student/wrong-analysis/chat',
        'POST',
        { answer_id: answerId, question: q },
      )
      setChatData(prev => ({
        messages: [...(prev?.messages || []), data.user_message, data.assistant_message],
      }))
      setInput('')
    } catch (err) {
      setError(errorMessage(err, '发送失败'))
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 bg-ai-soft/60 hover:bg-ai-soft text-ai-fg rounded-lg text-xs font-medium transition"
      >
        <span>继续问 AI（{messages.length} 条对话）</span>
        <span className="text-ai-fg/70">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {loadingHistory && messages.length === 0 ? (
            <div className="text-center py-3 text-xs text-n-400">
              <Loader2 className="inline animate-spin mr-1" size={12} />加载中...
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-2 text-xs text-n-400">还没有问过 AI，下面输入你的疑问</div>
          ) : (
            messages.map(m => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start items-start gap-2'}>
                {m.role === 'assistant' && (
                  <div className="flex-shrink-0 w-6 h-6 rounded-full bg-ai-soft flex items-center justify-center mt-0.5">
                    <Sparkles size={12} className="text-ai" />
                  </div>
                )}
                <div
                  className={
                    m.role === 'user'
                      ? 'bg-student-soft text-student-fg px-3 py-2 rounded-2xl rounded-tr-sm max-w-[80%] text-[13px] leading-relaxed whitespace-pre-line break-words border border-student/20'
                      : 'bg-ai-soft text-ai-fg px-3 py-2 rounded-2xl rounded-tl-sm max-w-[85%] text-[13px] leading-relaxed whitespace-pre-line break-words border border-ai/20'
                  }
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {error && <div className="text-xs text-danger px-1">{error}</div>}
          <div className="flex gap-2 items-end">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="还有什么不懂的？继续问..."
              rows={2}
              maxLength={1000}
              disabled={sending}
              className="flex-1 px-3 py-2 border border-n-200 rounded-lg text-sm bg-white outline-none focus:border-ai resize-none disabled:bg-n-50"
            />
            <button
              onClick={send}
              disabled={sending || !input.trim()}
              className="h-10 px-4 bg-ai text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50 transition flex items-center gap-1"
            >
              {sending ? <Loader2 className="animate-spin" size={14} /> : '提问'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

interface WrongAnswer {
  answer_id: number
  student_answer: string
  standard_answer: string
  knowledge_point: string
  submission_id: number
  submitted_at: string
  homework_id: number
  homework_title: string
  question_id: number
  question_text: string
  question_type: string
  options: string
  explanation: string
  order_index: number
  analysis: Record<string, unknown> | null
  practice_count: number
  attempt_count: number
  latest_attempt: Record<string, unknown> | null
  mastery_status: string
  is_repeat_error: boolean
  kp_error_count: number
}

interface WrongbookData {
  student_name: string
  total_wrong: number
  knowledge_points: string[]
  homeworks: { id: number; title: string }[]
  wrong_answers: WrongAnswer[]
}

interface PracticeQuestion {
  id: number
  question_type: string
  question_text: string
  options: string
  standard_answer: string
  explanation: string
  knowledge_point: string
}

interface PracticeResult {
  correct_count: number
  total_count: number
  details: { question_id: number; student_answer: string; is_correct: boolean; standard_answer: string; explanation: string }[]
}

export default function StudentWrongbookPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const toast = useToast()

  const [classId, setClassId] = useState('')
  const [filterKP, setFilterKP] = useState('')
  const [filterHW, setFilterHW] = useState('')
  // item 11: 支持从仪表盘「继续错题练习」深链带入掌握状态筛选，直接定位到要练的题
  const [filterMastery, setFilterMastery] = useState(() => searchParams.get('mastery') || '')
  const [expandedId, setExpandedId] = useState<number | null>(null)
  // security: 学生身份来自 cookie，前端不再以 query 里的 studentName 为身份依据。
  // 仅作为显示用：优先用 API 返回的，否则从 localStorage 取（与 PIN 登录写入的姓名一致）
  const [displayName, setDisplayName] = useState<string>('')

  // Practice state
  const [practices, setPractices] = useState<Record<number, PracticeQuestion[] | null>>({})
  const [practiceLoading, setPracticeLoading] = useState<Record<number, boolean>>({})
  const [practiceAnswers, setPracticeAnswers] = useState<Record<number, string[]>>({})
  const [practiceSubmitting, setPracticeSubmitting] = useState<Record<number, boolean>>({})
  const [practiceResults, setPracticeResults] = useState<Record<number, PracticeResult | null>>({})
  const [showPractice, setShowPractice] = useState<Record<number, boolean>>({})

  const wrongbookUrl = (() => {
    // 身份由 cookie 携带，URL 不再带 student_name
    const params = new URLSearchParams()
    if (filterKP) params.set('knowledge_point', filterKP)
    if (filterHW) params.set('homework_id', filterHW)
    if (filterMastery) params.set('mastery_status', filterMastery)
    const qs = params.toString()
    return `/api/student/wrongbook${qs ? `?${qs}` : ''}`
  })()
  const { data, loading, refetch, error: apiErrMsg } = useApi<WrongbookData>(wrongbookUrl)

  useEffect(() => {
    setClassId(searchParams.get('classId') || localStorage.getItem('student_class_id') || '')
    // 优先用 API 返回的姓名（来自 session）；URL query 仅在 API 还没返回前作 placeholder
    const queryName = searchParams.get('studentName') || ''
    const localName = (typeof window !== 'undefined' && localStorage.getItem('student_name')) || ''
    setDisplayName(queryName || localName)
  }, [searchParams])

  useEffect(() => {
    if (data?.student_name) setDisplayName(data.student_name)
  }, [data])

  // 401 → 回学生登录页（useApi 把 status 丢了，从 message 嗅探）
  useEffect(() => {
    if (apiErrMsg === '请先登录' || apiErrMsg === '请求失败（401）') {
      router.replace(`/s?next=${encodeURIComponent('/s/wrongbook')}`)
    }
  }, [apiErrMsg, router])

  // Generate practice questions
  const generatePractice = async (answerId: number) => {
    if (practices[answerId] !== undefined) {
      setShowPractice(prev => ({ ...prev, [answerId]: !prev[answerId] }))
      return
    }

    setPracticeLoading(prev => ({ ...prev, [answerId]: true }))
    try {
      const json = await apiSend<{ questions?: PracticeQuestion[] }>(
        '/api/student/generate-practice',
        'POST',
        { answer_id: answerId },
      )
      const qs = json.questions || []
      if (qs.length === 0) {
        toast('暂时没能生成练习题，请稍后再试', 'error')
        return
      }
      setPractices(prev => ({ ...prev, [answerId]: qs }))
      setPracticeAnswers(prev => ({ ...prev, [answerId]: ['', '', ''] }))
      setShowPractice(prev => ({ ...prev, [answerId]: true }))
    } catch (err) {
      // item 11: 生成失败要让学生看见、可重试，不再静默
      toast(errorMessage(err, '生成练习失败，请重试'), 'error')
    } finally {
      setPracticeLoading(prev => ({ ...prev, [answerId]: false }))
    }
  }

  // Submit practice
  const submitPractice = async (answerId: number) => {
    const qs = practices[answerId]
    const ans = practiceAnswers[answerId]
    if (!qs || !ans) return

    setPracticeSubmitting(prev => ({ ...prev, [answerId]: true }))
    try {
      const result = await apiSend<PracticeResult>(
        '/api/student/submit-practice',
        'POST',
        { answer_id: answerId, answers: ans },
      )
      setPracticeResults(prev => ({ ...prev, [answerId]: result }))
      // Refresh wrongbook data to update mastery status
      refetch()
    } catch (err) {
      // item 11: 提交失败要让学生看见、可重试
      toast(errorMessage(err, '提交练习失败，请重试'), 'error')
    } finally {
      setPracticeSubmitting(prev => ({ ...prev, [answerId]: false }))
    }
  }

  const parsedOptions = (optStr: string): string[] => {
    try { return JSON.parse(optStr) } catch { return [] }
  }

  const masteryColor = (s: string) => {
    switch (s) {
      case '初步掌握': return 'bg-success-soft text-success'
      case '已看解析': return 'bg-info-soft text-info'
      case '练习中': return 'bg-info-soft text-info'
      case '仍需巩固': return 'bg-warning-soft text-warning'
      case '反复出错': return 'bg-danger-soft text-danger'
      default: return 'bg-n-100 text-n-700'
    }
  }

  const getMasteryMessage = (correct: number, total: number) => {
    const rate = correct / total
    if (rate === 1) return { text: '全部掌握！', bg: 'bg-success-soft', color: 'text-success' }
    if (rate >= 0.67) return { text: '基本掌握，继续巩固', bg: 'bg-info-soft', color: 'text-info' }
    return { text: '还需加强，建议再次练习', bg: 'bg-warning-soft', color: 'text-warning' }
  }

  // 加载完成且没有显示用姓名时（cookie / localStorage 都没有），回学习中心
  if (!loading && !data && !displayName) {
    return (
      <div className="min-h-screen bg-n-50 flex items-center justify-center px-4">
        <div className="bg-white rounded-2xl border border-n-200 p-8 text-center max-w-sm">
          <p className="text-n-500 text-sm mb-4">请从学习中心进入错题本</p>
          <button onClick={() => router.push('/s')} className="px-6 py-2 bg-student text-white rounded-lg text-sm font-medium shadow-cta active:scale-[0.99] transition">
            返回学习中心
          </button>
        </div>
      </div>
    )
  }

  // 按知识点聚合
  const kpAgg: { name: string; total: number; mastered: number; pending: number }[] = data ? (() => {
    const map = new Map<string, { total: number; mastered: number; pending: number }>()
    for (const wa of data.wrong_answers) {
      const kp = wa.knowledge_point || '未分类'
      if (!map.has(kp)) map.set(kp, { total: 0, mastered: 0, pending: 0 })
      const m = map.get(kp)!
      m.total++
      if (wa.mastery_status === '初步掌握') m.mastered++
      if (wa.mastery_status === '待处理' || wa.mastery_status === '仍需巩固') m.pending++
    }
    return Array.from(map.entries())
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total)
  })() : []

  const summary = data ? {
    total: data.total_wrong,
    mastered: data.wrong_answers.filter(w => w.mastery_status === '初步掌握').length,
    pending: data.wrong_answers.filter(w => w.mastery_status === '待处理').length,
  } : null
  const masteryPct = summary && summary.total > 0 ? Math.round((summary.mastered / summary.total) * 100) : 0

  return (
    <div className="min-h-screen bg-n-50">
      {/* Hero：student 渐变 */}
      <header className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-4 pb-8 rounded-b-3xl sticky top-0 z-10">
        <div className="max-w-lg mx-auto">
          <div className="flex items-start gap-3">
            <button
              onClick={() => router.push(`/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(displayName)}`)}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white shrink-0"
              aria-label="返回"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            </button>
            <div className="flex-1 min-w-0">
              <div className="text-[12px] text-white/75">错题本</div>
              <h1 className="text-[22px] font-semibold tracking-tight">{displayName} 的错题</h1>
            </div>
          </div>
          {summary ? (
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div>
                <div className="text-[22px] font-mono tabular font-semibold leading-none">{summary.total}</div>
                <div className="text-[10.5px] text-white/75 mt-1">累计错题</div>
              </div>
              <div>
                <div className="text-[22px] font-mono tabular font-semibold leading-none">{summary.pending}</div>
                <div className="text-[10.5px] text-white/75 mt-1">待处理</div>
              </div>
              <div>
                <div className="text-[22px] font-mono tabular font-semibold leading-none">{summary.mastered}</div>
                <div className="text-[10.5px] text-white/75 mt-1">已掌握</div>
              </div>
            </div>
          ) : null}
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 py-4 space-y-4">
        {/* 掌握率 */}
        {summary && summary.total > 0 ? (
          <div className="bg-white rounded-xl border border-n-200 p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[13px] text-n-700 font-medium">掌握进度</span>
              <span className="text-[13px] text-student font-mono tabular font-semibold">{masteryPct}%</span>
            </div>
            <div className="h-2 bg-n-100 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-student to-student-fg rounded-full transition-all duration-500" style={{ width: `${masteryPct}%` }} />
            </div>
            <p className="text-[11px] text-n-500 mt-1.5 font-mono tabular">
              已掌握 {summary.mastered} / {summary.total} 道，加油！
            </p>
          </div>
        ) : null}

        {/* 按知识点聚合 */}
        {kpAgg.length > 0 ? (
          <div className="bg-white rounded-xl border border-n-200 p-4">
            <h2 className="text-[13.5px] font-semibold text-n-900 mb-3">按知识点聚合</h2>
            <div className="space-y-2.5">
              {kpAgg.slice(0, 6).map(kp => {
                const rate = Math.round((kp.mastered / kp.total) * 100)
                return (
                  <div key={kp.name}>
                    <div className="flex items-center justify-between text-[12.5px] mb-1 gap-2">
                      <span className="text-n-800 truncate">{kp.name}</span>
                      <span className="text-n-500 font-mono tabular shrink-0">
                        {kp.mastered}<span className="text-n-300">/</span>{kp.total}
                      </span>
                    </div>
                    <div className="h-1.5 bg-n-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${rate >= 80 ? 'bg-success' : rate >= 50 ? 'bg-info' : 'bg-warning'}`} style={{ width: `${rate}%` }} />
                    </div>
                  </div>
                )
              })}
              {kpAgg.length > 6 ? (
                <div className="text-center text-[11.5px] text-n-400 pt-1">还有 <span className="font-mono tabular">{kpAgg.length - 6}</span> 个知识点</div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Filters */}
        <div className="bg-white rounded-xl border border-n-200 p-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-n-600 mb-1">知识点</label>
            <select value={filterKP} onChange={e => setFilterKP(e.target.value)}
              className="w-full px-3 py-2.5 border border-n-200 rounded-xl text-sm bg-n-50 outline-none focus:border-student focus:bg-white">
              <option value="">全部知识点</option>
              {data?.knowledge_points.map(kp => <option key={kp} value={kp}>{kp}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-n-600 mb-1">作业</label>
              <select value={filterHW} onChange={e => setFilterHW(e.target.value)}
                className="w-full px-3 py-2.5 border border-n-200 rounded-xl text-sm bg-n-50 outline-none focus:border-student focus:bg-white">
                <option value="">全部作业</option>
                {data?.homeworks.map(h => <option key={h.id} value={h.id}>{h.title}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-n-600 mb-1">掌握状态</label>
              <select value={filterMastery} onChange={e => setFilterMastery(e.target.value)}
                className="w-full px-3 py-2.5 border border-n-200 rounded-xl text-sm bg-n-50 outline-none focus:border-student focus:bg-white">
                <option value="">全部</option>
                <option value="待处理">待处理</option>
                <option value="已看解析">已看解析</option>
                <option value="练习中">练习中</option>
                <option value="初步掌握">初步掌握</option>
                <option value="仍需巩固">仍需巩固</option>
              </select>
            </div>
          </div>
        </div>

        {/* Wrong questions list */}
        {loading ? (
          <div className="text-center py-12">
            <div className="w-8 h-8 border-[3px] border-student/30 border-t-student rounded-full animate-spin mx-auto"></div>
            <p className="text-sm text-n-400 mt-3">加载中...</p>
          </div>
        ) : !data || data.wrong_answers.length === 0 ? (
          <div className="bg-white rounded-xl border border-n-200 p-8 text-center">
            <p className="text-n-400 text-sm">暂无错题记录</p>
          </div>
        ) : (
          <div className="space-y-3">
            {data.wrong_answers.map(wa => (
              <div key={wa.answer_id} className="bg-white rounded-xl border border-n-200 overflow-hidden">
                {/* Question header - clickable */}
                <div onClick={() => setExpandedId(expandedId === wa.answer_id ? null : wa.answer_id)}
                  className="px-4 py-3 cursor-pointer hover:bg-n-50 active:bg-n-100 transition">
                  <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                    <span className="text-xs text-n-500">{wa.homework_title}</span>
                    {wa.knowledge_point && (
                      <span className="px-2 py-0.5 bg-info-soft text-info rounded text-xs">{wa.knowledge_point}</span>
                    )}
                    <span className={`px-2 py-0.5 rounded text-xs ${masteryColor(wa.mastery_status)}`}>
                      {wa.mastery_status}
                    </span>
                    {wa.is_repeat_error && (
                      <span className="px-2 py-0.5 bg-danger-soft text-danger rounded text-xs font-medium">
                        反复出错 {wa.kp_error_count}次
                      </span>
                    )}
                  </div>
                  {/* 卡片预览：剥掉占位符/markdown 图片避免 URL 撑爆 line-clamp */}
                  <p className="text-sm text-n-800 line-clamp-2">
                    {(wa.question_text || '')
                      .replace(/!\[[^\]]*\]\([^)]+\)/g, '[图]')
                      .replace(/\[图片\d+\]/g, '[图]')
                      .replace(/\[公式\d*\]/g, '[公式]')}
                  </p>
                </div>

                {/* Expanded content */}
                {expandedId === wa.answer_id && (
                  <div className="border-t px-4 py-4 space-y-4">
                    {/* Question text */}
                    <div>
                      <h4 className="text-xs font-bold text-n-700 mb-2">题目</h4>
                      <div className="text-sm text-n-800">
                        <QuestionText text={wa.question_text} imgClassName="my-2 max-w-[280px] max-h-[200px] rounded border border-n-200 block object-contain" />
                      </div>
                      {wa.question_type === 'choice' && (
                        <div className="mt-2 space-y-1">
                          {parsedOptions(wa.options).map((opt, i) => (
                            <p key={i} className="text-sm text-n-600 ml-2">
                              {String.fromCharCode(65 + i)}.{' '}
                              <QuestionText text={opt} imgClassName="my-1 max-w-[200px] max-h-[120px] rounded border border-n-200 inline-block object-contain" />
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Answer comparison */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-danger-soft rounded-lg p-3">
                        <p className="text-xs font-medium text-danger mb-1">我的答案</p>
                        <p className="text-sm text-danger">{wa.student_answer || '未作答'}</p>
                      </div>
                      <div className="bg-success-soft rounded-lg p-3">
                        <p className="text-xs font-medium text-success mb-1">正确答案</p>
                        <p className="text-sm text-success">{wa.standard_answer}</p>
                      </div>
                    </div>

                    {/* AI analysis */}
                    {wa.analysis && (
                      <div>
                        <AIBlock title="AI 分析">
                          {typeof wa.analysis.test_point === 'string' && wa.analysis.test_point && (
                            <AISection label="考点">{wa.analysis.test_point}</AISection>
                          )}
                          {typeof wa.analysis.mistake_reason === 'string' && wa.analysis.mistake_reason && (
                            <AISection label="错因">{wa.analysis.mistake_reason}</AISection>
                          )}
                          {typeof wa.analysis.study_suggestion === 'string' && wa.analysis.study_suggestion && (
                            <AISection label="学习建议">{wa.analysis.study_suggestion}</AISection>
                          )}
                        </AIBlock>
                        {/* Feature ②：错题 AI 多轮答疑 */}
                        <WrongAnalysisChat answerId={wa.answer_id} />
                      </div>
                    )}

                    {/* Standard explanation */}
                    {wa.explanation && (
                      <div className="bg-info-soft rounded-lg p-3">
                        <h4 className="text-xs font-bold text-info mb-1">标准解析</h4>
                        <p className="text-sm text-info">{wa.explanation}</p>
                      </div>
                    )}

                    {/* Practice section */}
                    <div className="bg-ai-soft rounded-lg p-3">
                      <div className="flex items-center justify-between mb-2">
                        <h4 className="text-xs font-bold text-ai-fg">同类练习</h4>
                        {wa.practice_count > 0 && wa.attempt_count > 0 && (
                          <span className="text-xs text-ai-fg">
                            最近 {wa.latest_attempt ? `${wa.latest_attempt.correct_count}/${wa.latest_attempt.total_count}` : ''}
                          </span>
                        )}
                      </div>

                      {/* Generate / Toggle button */}
                      <button
                        onClick={() => generatePractice(wa.answer_id)}
                        disabled={practiceLoading[wa.answer_id]}
                        className="w-full py-2.5 bg-ai text-white rounded-lg text-sm font-medium hover:opacity-90 active:opacity-95 disabled:opacity-50 transition"
                      >
                        {practiceLoading[wa.answer_id] ? '生成中...' :
                          practices[wa.answer_id] ? (showPractice[wa.answer_id] ? '收起练习' : '查看练习') :
                            wa.practice_count > 0 ? '重新练习' : '生成同类练习'}
                      </button>

                      {/* Practice questions */}
                      {practices[wa.answer_id] && showPractice[wa.answer_id] && (
                        <div className="mt-3 space-y-3">
                          {practices[wa.answer_id]!.map((pq, pi) => (
                            <div key={pq.id} className="bg-white rounded-lg p-3 border border-ai/20">
                              <div className="text-sm font-medium text-n-900 mb-2">
                                {pi + 1}.{' '}
                                <QuestionText text={pq.question_text} imgClassName="my-2 max-w-[280px] max-h-[200px] rounded border border-n-200 inline-block object-contain" />
                              </div>
                              {pq.question_type === 'choice' && parsedOptions(pq.options).length > 0 ? (
                                <div className="space-y-1.5">
                                  {parsedOptions(pq.options).map((opt, oi) => {
                                    const letter = String.fromCharCode(65 + oi)
                                    const selected = (practiceAnswers[wa.answer_id]?.[pi] || '') === letter
                                    const result = practiceResults[wa.answer_id]?.details[pi]
                                    const isCorrect = result?.is_correct
                                    const showResult = !!result

                                    let optStyle = 'border-n-200 hover:border-ai/40'
                                    if (selected && !showResult) optStyle = 'border-ai bg-ai-soft'
                                    if (showResult && selected && isCorrect) optStyle = 'border-success bg-success-soft'
                                    if (showResult && selected && !isCorrect) optStyle = 'border-danger bg-danger-soft'
                                    if (showResult && !selected && letter === result?.standard_answer) optStyle = 'border-success bg-success-soft'

                                    return (
                                      <button
                                        key={oi}
                                        onClick={() => {
                                          if (practiceResults[wa.answer_id]) return
                                          const newAns = [...(practiceAnswers[wa.answer_id] || ['', '', ''])]
                                          newAns[pi] = letter
                                          setPracticeAnswers(prev => ({ ...prev, [wa.answer_id]: newAns }))
                                        }}
                                        disabled={!!practiceResults[wa.answer_id]}
                                        className={`w-full text-left px-3 py-2 rounded-lg border text-sm transition ${optStyle}`}
                                      >
                                        <span className="font-medium mr-1">{letter}.</span>{opt}
                                      </button>
                                    )
                                  })}
                                </div>
                              ) : (
                                <div>
                                  <input
                                    type="text"
                                    value={practiceAnswers[wa.answer_id]?.[pi] || ''}
                                    onChange={e => {
                                      const newAns = [...(practiceAnswers[wa.answer_id] || ['', '', ''])]
                                      newAns[pi] = e.target.value
                                      setPracticeAnswers(prev => ({ ...prev, [wa.answer_id]: newAns }))
                                    }}
                                    disabled={!!practiceResults[wa.answer_id]}
                                    placeholder="输入答案"
                                    className="w-full px-3 py-2 border border-n-200 rounded-lg text-sm outline-none focus:border-ai disabled:bg-n-50"
                                  />
                                </div>
                              )}
                              {/* Show result feedback */}
                              {practiceResults[wa.answer_id]?.details[pi] && (
                                <div className={`mt-2 text-xs p-2 rounded ${practiceResults[wa.answer_id]!.details[pi].is_correct ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                                  {practiceResults[wa.answer_id]!.details[pi].is_correct
                                    ? '回答正确！'
                                    : `回答错误，正确答案：${practiceResults[wa.answer_id]!.details[pi].standard_answer}`}
                                  {practiceResults[wa.answer_id]!.details[pi].explanation && (
                                    <p className="text-n-600 mt-1">解析：{practiceResults[wa.answer_id]!.details[pi].explanation}</p>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}

                          {/* Submit / Result */}
                          {!practiceResults[wa.answer_id] ? (
                            <button
                              onClick={() => submitPractice(wa.answer_id)}
                              disabled={practiceSubmitting[wa.answer_id]}
                              className="w-full py-3 bg-ai text-white rounded-lg text-sm font-medium hover:opacity-90 active:opacity-95 disabled:opacity-50 transition"
                            >
                              {practiceSubmitting[wa.answer_id] ? '提交中...' : '提交练习'}
                            </button>
                          ) : (
                            <div className={`p-4 rounded-lg text-center ${getMasteryMessage(practiceResults[wa.answer_id]!.correct_count, practiceResults[wa.answer_id]!.total_count).bg}`}>
                              <p className={`font-bold text-lg ${getMasteryMessage(practiceResults[wa.answer_id]!.correct_count, practiceResults[wa.answer_id]!.total_count).color}`}>
                                {getMasteryMessage(practiceResults[wa.answer_id]!.correct_count, practiceResults[wa.answer_id]!.total_count).text}
                              </p>
                              <p className="text-sm text-n-500 mt-1">
                                答对 {practiceResults[wa.answer_id]!.correct_count}/{practiceResults[wa.answer_id]!.total_count}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Submitted time */}
                    <p className="text-xs text-n-400">提交时间：{wa.submitted_at?.slice(0, 16)}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="h-4"></div>
      </div>
    </div>
  )
}
