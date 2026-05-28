'use client'

import { useState, useEffect, useRef } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { readDraft, writeDraft, clearDraft } from '@/lib/draft'
import { useToast, useConfirm } from '@/components/ui'
import { LoadingView, ErrorView } from './_components/StatusViews'
import { StartPhase } from './_components/StartPhase'
import { AnswerPhase } from './_components/AnswerPhase'
import { ConfirmPhase } from './_components/ConfirmPhase'
import { GradingPhase } from './_components/GradingPhase'
import { ResultPhase } from './_components/ResultPhase'
import type {
  HomeworkData,
  WrongAnalysis,
  SubmitResult,
  PracticeQuestion,
  PracticeResult,
  Phase,
} from './_components/shared'

/**
 * 学生端做作业页：四阶段状态机（start → answer → confirm → result）。
 * 各阶段视图拆分在 _components/ 下（原 1106 行单文件）。本文件保留为入口容器，
 * 持有全部 state、数据获取与业务 handler，把展示交给子组件。
 */
export default function StudentHomeworkPage() {
  const params = useParams()
  const searchParams = useSearchParams()
  const toast = useToast()
  const confirm = useConfirm()
  const hwId = params.id as string
  const viewStudent = searchParams.get('viewStudent')

  const [hw, setHw] = useState<HomeworkData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [phase, setPhase] = useState<Phase>('start')

  // Start phase
  const [studentName, setStudentName] = useState(viewStudent || '')
  // 已登录学生用 #9 的登录身份，锁定姓名、不再重复输入
  const [nameLocked, setNameLocked] = useState(false)

  // Answer phase
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})

  // Submit
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<SubmitResult | null>(null)

  // Wrong analysis
  const [analyses, setAnalyses] = useState<Record<number, WrongAnalysis>>({})
  const [showAnalysis, setShowAnalysis] = useState<Record<number, boolean>>({})
  const [analysisLoading, setAnalysisLoading] = useState<Record<number, boolean>>({})

  // Practice
  const [practices, setPractices] = useState<Record<number, PracticeQuestion[] | null>>({})
  const [practiceLoading, setPracticeLoading] = useState<Record<number, boolean>>({})
  const [practiceAnswers, setPracticeAnswers] = useState<Record<number, string[]>>({})
  const [practiceSubmitting, setPracticeSubmitting] = useState<Record<number, boolean>>({})
  const [practiceResults, setPracticeResults] = useState<Record<number, PracticeResult | null>>({})
  const [showPractice, setShowPractice] = useState<Record<number, boolean>>({})

  // Draft 草稿恢复 / 自动保存
  const draftPromptedRef = useRef(false)
  // P5-D: result phase 自动加载错题 AI 详细分析（只触发一次）
  const autoAnalysisTriggeredRef = useRef(false)

  useEffect(() => {
    fetchHomework()
  }, [hwId])

  // 学生已通过 PIN 登录（#9）→ 直接带入登录身份，作业页不再让重复输姓名
  useEffect(() => {
    if (viewStudent) return
    const authed = localStorage.getItem('student_authed') === '1'
    const saved = localStorage.getItem('student_name')
    if (authed && saved) {
      setStudentName(saved)
      setNameLocked(true)
    }
  }, [viewStudent])

  // 进入 answer phase 时尝试恢复草稿（只 prompt 一次）
  useEffect(() => {
    if (phase !== 'answer') return
    if (draftPromptedRef.current) return
    // 仅作答模式（非教师查看 viewStudent）才走草稿流
    if (viewStudent) return
    const name = studentName.trim()
    if (!name) return
    draftPromptedRef.current = true
    // item 10: 先查本地 localStorage（同设备最快），没有再查服务端草稿（换设备 / 清缓存也能恢复）
    void (async () => {
      let restoreAnswers: Record<string, string> | null = null
      let restorePractice: Record<number, string[]> | undefined
      let restoreIndex = 0
      const local = readDraft(hwId, name)
      if (local) {
        restoreAnswers = local.answers || {}
        restorePractice = local.practiceAnswers
        restoreIndex = local.currentIndex || 0
      } else {
        try {
          // security: 学生身份来自 student_session cookie；不再 query 里挂学生名
          const res = await fetch(`/api/objective-homeworks/${hwId}/draft`)
          if (res.ok) {
            const data = await res.json()
            if (data.draft?.answers && Object.keys(data.draft.answers).length > 0) {
              restoreAnswers = data.draft.answers
              restoreIndex = data.draft.current_index || 0
            }
          }
        } catch {
          /* 服务端草稿拉取失败：静默，等同无草稿 */
        }
      }
      if (!restoreAnswers || Object.keys(restoreAnswers).length === 0) return
      const ok = await confirm({
        message: '检测到上次未完成的答题，是否继续？（点重新开始会清空之前的答案）',
        confirmText: '继续答题',
        cancelText: '重新开始',
      })
      if (ok) {
        setAnswers(restoreAnswers)
        if (restorePractice) setPracticeAnswers(restorePractice)
        const maxIdx = (hw?.questions.length || 1) - 1
        setCurrentIndex(Math.min(Math.max(0, restoreIndex), maxIdx >= 0 ? maxIdx : 0))
      } else {
        clearDraft(hwId, name)
        // 同步清掉服务端草稿（PUT 空内容）；身份从 cookie 取
        void fetch(`/api/objective-homeworks/${hwId}/draft`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ answers: {}, current_index: 0 }),
        }).catch(() => {})
      }
    })()
  }, [phase, hwId, studentName, viewStudent, hw])

  // 答题中 debounce 500ms 自动写入 localStorage（同设备即时断点）
  useEffect(() => {
    if (phase !== 'answer') return
    if (viewStudent) return
    const name = studentName.trim()
    if (!name) return
    const t = setTimeout(() => {
      writeDraft(hwId, name, {
        answers,
        practiceAnswers,
        currentIndex,
      })
    }, 500)
    return () => clearTimeout(t)
  }, [phase, hwId, studentName, viewStudent, answers, practiceAnswers, currentIndex])

  // item 10: 答题中 debounce 3s 同步到服务端草稿（跨设备 / 清缓存兜底）
  useEffect(() => {
    if (phase !== 'answer') return
    if (viewStudent) return
    const name = studentName.trim()
    if (!name) return
    if (Object.keys(answers).length === 0) return
    const t = setTimeout(() => {
      void fetch(`/api/objective-homeworks/${hwId}/draft`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers, current_index: currentIndex }),
      }).catch(() => {})
    }, 3000)
    return () => clearTimeout(t)
  }, [phase, hwId, studentName, viewStudent, answers, currentIndex])

  // P5-D: 进入 result 视图时自动加载所有错题的 AI 详细分析
  // - 仅对错题（is_correct === false）触发
  // - 仅触发一次（autoAnalysisTriggeredRef）
  // - 如果提交时 analyses 已经从后端返回，则只把 showAnalysis 打开，不重复请求
  useEffect(() => {
    if (phase !== 'result') return
    if (!result) return
    if (autoAnalysisTriggeredRef.current) return
    const wrongs = result.details.filter(d => !d.is_correct)
    if (wrongs.length === 0) {
      autoAnalysisTriggeredRef.current = true
      return
    }
    autoAnalysisTriggeredRef.current = true
    for (const d of wrongs) {
      const answerId = result.answer_id_map[d.question_id] || d.question_id
      if (analyses[answerId]) {
        // 已有分析数据（submit 时返回）：仅展开
        setShowAnalysis(prev => prev[answerId] ? prev : { ...prev, [answerId]: true })
      } else if (!analysisLoading[answerId]) {
        // 没有数据：触发加载（handleLoadAnalysis 内部会处理 loading 和 showAnalysis）
        handleLoadAnalysis(answerId)
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, result])

  const fetchHomework = async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/objective-homeworks/${hwId}`)
      if (res.status === 401) {
        // 未登录：让 / s 重新走 PIN 登录，回登录页后再回作业页
        if (typeof window !== 'undefined') {
          window.location.href = `/s?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
        }
        return
      }
      if (!res.ok) { setError('作业不存在或已关闭'); setLoading(false); return }
      const data = await res.json()
      if (data.status === 'draft') { setError('作业尚未发布'); setLoading(false); return }

      // 查看模式：跳过截止时间检查，直接加载已有提交结果
      if (viewStudent) {
        const existing = (data.submissions || []).find(
          (s: { student_name: string }) => s.student_name === viewStudent
        )
        if (existing) {
          setHw(data)
          await loadExistingResult(existing.id, data)
        } else {
          setError(`${viewStudent} 尚未提交这份作业`)
        }
        setLoading(false)
        return
      }

      if (data.status === 'closed') { setError('作业已关闭'); setLoading(false); return }
      if (data.deadline && new Date(data.deadline) < new Date()) { setError('作业已截止，无法提交'); setLoading(false); return }
      setHw(data)
    } catch { setError('加载失败，请重试') }
    setLoading(false)
  }

  const loadExistingResult = async (submissionId: number, hwData: HomeworkData) => {
    try {
      const res = await fetch(`/api/objective-homeworks/${hwId}/results`)
      if (!res.ok) return
      const resultsData = await res.json()
      // 学生 / 家长视角：后端只返回 my_submission（单条）
      // 教师查看 viewStudent 时仍是教师身份，走 students[] 数组
      let student: Record<string, unknown> | undefined
      if (resultsData.my_submission) {
        const ms = resultsData.my_submission as { id: number }
        if (ms.id === submissionId) student = resultsData.my_submission
      } else if (Array.isArray(resultsData.students)) {
        student = resultsData.students.find((s: { id: number }) => s.id === submissionId)
      }
      if (!student) return

      const rawDetails = (student.details as Record<string, unknown>[] | undefined) || []
      const details = rawDetails.map(d => ({
        question_id: d.question_id as number,
        student_answer: d.student_answer as string,
        is_correct: d.is_correct === 1,
        score: d.is_correct === 1 ? (d.score as number) : 0,
        standard_answer: d.standard_answer as string,
        knowledge_point: (d.knowledge_point as string) || '',
      }))

      const answerIdMap: Record<number, number> = {}
      for (const d of rawDetails) {
        answerIdMap[d.question_id as number] = d.id as number
      }

      setResult({
        submission_id: submissionId,
        total_score: student.total_score as number,
        max_score: student.max_score as number,
        details,
        answer_id_map: answerIdMap,
        analyses: {},
      })
      setStudentName(viewStudent!)
      setPhase('result')
    } catch { /* ignore */ }
  }

  const totalQuestions = hw?.questions.length || 0
  const answeredCount = hw ? hw.questions.filter(q => answers[String(q.id)]?.trim()).length : 0
  const currentQuestion = hw?.questions[currentIndex]

  const handleStart = () => {
    if (!studentName.trim()) { toast('请输入你的姓名', 'error'); return }
    setPhase('answer')
  }

  const handleSelectAnswer = (questionId: number, value: string) => {
    setAnswers(prev => ({ ...prev, [String(questionId)]: value }))
  }

  const handleNext = () => {
    if (currentIndex < totalQuestions - 1) setCurrentIndex(currentIndex + 1)
  }

  const handlePrev = () => {
    if (currentIndex > 0) setCurrentIndex(currentIndex - 1)
  }

  const handleSubmit = async () => {
    if (answeredCount < totalQuestions) {
      const unanswered = totalQuestions - answeredCount
      const ok = await confirm({ message: `还有 ${unanswered} 题未作答，确定提交吗？`, danger: true })
      if (!ok) return
    }
    setSubmitting(true)
    // 进入「AI 批改中」整屏过场，让等待不再是干瞪着按钮转圈
    setPhase('grading')
    try {
      // security: 学生身份来自 student_session cookie；body 不再带 student_name
      const res = await fetch(`/api/objective-homeworks/${hwId}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      })
      const data = await res.json()
      if (res.ok) {
        // 提交成功（或已提交过）后立即清除本地草稿
        clearDraft(hwId, studentName.trim())
        if (data.already_submitted) {
          toast('你已经提交过这份作业了，不能重复提交。', 'info')
          const classId = localStorage.getItem('student_class_id')
          const name = localStorage.getItem('student_name')
          if (classId && name) {
            window.location.href = `/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(name)}`
          } else {
            window.location.href = '/s'
          }
          return
        }
        setResult(data)
        if (data.analyses) {
          const mapped: Record<number, WrongAnalysis> = {}
          for (const [answerId, analysis] of Object.entries(data.analyses)) {
            mapped[parseInt(answerId)] = analysis as WrongAnalysis
          }
          setAnalyses(mapped)
        }
        setPhase('result')
      } else {
        toast(data.error || '提交失败', 'error')
        setPhase('confirm')
      }
    } catch {
      toast('网络错误，请重试', 'error')
      setPhase('confirm')
    }
    setSubmitting(false)
  }

  const handleLoadAnalysis = async (answerId: number) => {
    if (analyses[answerId]) {
      setShowAnalysis(prev => ({ ...prev, [answerId]: !prev[answerId] }))
      return
    }
    setAnalysisLoading(prev => ({ ...prev, [answerId]: true }))
    try {
      const res = await fetch('/api/student/wrong-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer_id: answerId }),
      })
      const data = await res.json()
      // item 11: 失败要让学生看见、可重试，不再静默
      if (!res.ok) throw new Error(data.error || '加载解析失败')
      setAnalyses(prev => ({ ...prev, [answerId]: data }))
      setShowAnalysis(prev => ({ ...prev, [answerId]: true }))
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载解析失败，请重试', 'error')
    } finally { setAnalysisLoading(prev => ({ ...prev, [answerId]: false })) }
  }

  const handleGeneratePractice = async (answerId: number) => {
    if (practices[answerId] !== undefined) {
      setShowPractice(prev => ({ ...prev, [answerId]: !prev[answerId] }))
      return
    }
    setPracticeLoading(prev => ({ ...prev, [answerId]: true }))
    try {
      const res = await fetch('/api/student/generate-practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer_id: answerId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '生成练习失败')
      const qs = data.questions || []
      if (qs.length === 0) throw new Error('暂时没能生成练习题，请稍后再试')
      setPractices(prev => ({ ...prev, [answerId]: qs }))
      setPracticeAnswers(prev => ({ ...prev, [answerId]: ['', '', ''] }))
      setShowPractice(prev => ({ ...prev, [answerId]: true }))
    } catch (err) {
      toast(err instanceof Error ? err.message : '生成练习失败，请重试', 'error')
    } finally { setPracticeLoading(prev => ({ ...prev, [answerId]: false })) }
  }

  const handleSubmitPractice = async (answerId: number) => {
    const qs = practices[answerId]
    const ans = practiceAnswers[answerId]
    if (!qs || !ans) return
    for (let i = 0; i < qs.length; i++) {
      if (!ans[i]?.trim()) { toast(`第 ${i + 1} 题尚未作答`, 'error'); return }
    }
    setPracticeSubmitting(prev => ({ ...prev, [answerId]: true }))
    try {
      const res = await fetch('/api/student/submit-practice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer_id: answerId, answers: ans }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '提交练习失败')
      setPracticeResults(prev => ({ ...prev, [answerId]: data }))
    } catch (err) {
      toast(err instanceof Error ? err.message : '提交练习失败，请重试', 'error')
    } finally { setPracticeSubmitting(prev => ({ ...prev, [answerId]: false })) }
  }

  // ── Loading / Error ──
  if (loading) return <LoadingView />

  if (error) return <ErrorView error={error} viewStudent={viewStudent} />

  if (!hw) return null

  // ── 纯文字通知作业（教师创建时选了"仅文字通知"模式，无题目 + 有 description）──
  // 直接渲染说明文字让学生看，不进入答题流程
  if (totalQuestions === 0) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-purple-50">
        <div className="max-w-2xl mx-auto px-4 py-12">
          <div className="bg-white rounded-2xl shadow-lg p-8">
            <div className="flex items-center gap-2 mb-4">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-medium">📋 通知</span>
              {hw.subject ? <span className="text-xs text-n-500">{hw.subject}</span> : null}
            </div>
            <h1 className="text-2xl font-bold text-n-900 mb-1">{hw.title}</h1>
            {hw.deadline ? <p className="text-sm text-n-500 mb-6">截止时间：{hw.deadline}</p> : <div className="mb-6" />}
            <div className="border-t border-n-100 pt-6">
              {hw.description
                ? <div className="text-[15px] text-n-800 leading-loose whitespace-pre-wrap break-words">{hw.description}</div>
                : <div className="text-n-400 italic">（老师未填写通知内容）</div>}
            </div>
            <div className="mt-8 pt-4 border-t border-n-100 text-center text-[12.5px] text-n-400">
              这是一条文字通知，无需作答。
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── Phase: Start ──
  if (phase === 'start') {
    return (
      <StartPhase
        hw={hw}
        totalQuestions={totalQuestions}
        studentName={studentName}
        setStudentName={setStudentName}
        nameLocked={nameLocked}
        handleStart={handleStart}
      />
    )
  }

  // ── Phase: Grading（AI 批改中过场） ──
  if (phase === 'grading') {
    return <GradingPhase title={hw.title} />
  }

  // ── Phase: Answer ──
  if (phase === 'answer' && currentQuestion) {
    return (
      <AnswerPhase
        hw={hw}
        currentQuestion={currentQuestion}
        currentIndex={currentIndex}
        setCurrentIndex={setCurrentIndex}
        totalQuestions={totalQuestions}
        answeredCount={answeredCount}
        answers={answers}
        handleSelectAnswer={handleSelectAnswer}
        handleNext={handleNext}
        handlePrev={handlePrev}
        setPhase={setPhase}
      />
    )
  }

  // ── Phase: Confirm ──
  if (phase === 'confirm') {
    return (
      <ConfirmPhase
        hw={hw}
        totalQuestions={totalQuestions}
        answeredCount={answeredCount}
        answers={answers}
        setPhase={setPhase}
        setCurrentIndex={setCurrentIndex}
        handleSubmit={handleSubmit}
        submitting={submitting}
      />
    )
  }

  // ── Phase: Result ──
  if (phase === 'result' && result) {
    return (
      <ResultPhase
        hw={hw}
        result={result}
        studentName={studentName}
        viewStudent={viewStudent}
        analyses={analyses}
        practices={practices}
        practiceResults={practiceResults}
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
  }

  return null
}
