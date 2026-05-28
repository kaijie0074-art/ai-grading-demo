'use client'

/**
 * 客观题作业详情页：入口容器。
 * 持有数据获取与复核 / 复习包 state，各 UI 区块拆分在 _components/ 下（原 837 行单文件）。
 */

import { useCallback, useState, useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { apiGet, apiSend } from '@/lib/api-client'
import { HomeworkHeader, HomeworkKpiCards } from './_components/HomeworkHeader'
import {
  SubmissionsTable,
  UnsubmittedStudents,
  PerQuestionTable,
  TopWrongQuestions,
  WeakKnowledgePoints,
  QuestionList,
} from './_components/ResultTables'
import { StudentDetail } from './_components/StudentDetail'
import type {
  AnswerDetail,
  HomeworkDetail,
  ResultsData,
  ReviewForm,
  ReviewPackage,
} from './_components/shared'

export default function ObjectiveHomeworkDetailPage() {
  const params = useParams()
  const router = useRouter()
  const hwId = params.id as string

  const [hw, setHw] = useState<HomeworkDetail | null>(null)
  const [results, setResults] = useState<ResultsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedStudent, setSelectedStudent] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [reviewForms, setReviewForms] = useState<Record<number, ReviewForm>>({})
  const [reviewSaving, setReviewSaving] = useState<Record<number, boolean>>({})
  const [reviewPackages, setReviewPackages] = useState<Record<number, ReviewPackage | null>>({})
  const [packageLoading, setPackageLoading] = useState<Record<number, boolean>>({})
  const [expandedPackage, setExpandedPackage] = useState<number | null>(null)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const [hwData, resultsData] = await Promise.all([
        apiGet<HomeworkDetail>(`/api/objective-homeworks/${hwId}`),
        apiGet<ResultsData>(`/api/objective-homeworks/${hwId}/results`),
      ])
      setHw(hwData)
      setResults(resultsData)
    } catch {
      /* hw 保持 null，渲染"作业不存在" */
    } finally {
      setLoading(false)
    }
  }, [hwId])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const copyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/s/homework/${hwId}`).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const updateStatus = async (body: Record<string, unknown>) => {
    await apiSend(`/api/objective-homeworks/${hwId}`, 'PUT', body)
    fetchData()
  }

  const initReviewForm = (answer: AnswerDetail) => {
    if (!reviewForms[answer.id]) {
      setReviewForms(prev => ({
        ...prev,
        [answer.id]: {
          teacher_is_correct: answer.teacher_is_correct !== null ? !!answer.teacher_is_correct : !!answer.is_correct,
          teacher_score: answer.teacher_score !== null ? String(answer.teacher_score) : String(answer.score),
          teacher_note: answer.teacher_note || '',
        },
      }))
    }
  }

  const handleReviewSave = async (answerId: number) => {
    const form = reviewForms[answerId]
    if (!form) return
    setReviewSaving(prev => ({ ...prev, [answerId]: true }))
    try {
      await apiSend(`/api/objective-submissions/${answerId}/review`, 'PUT', {
        teacher_is_correct: form.teacher_is_correct,
        teacher_score: parseFloat(form.teacher_score) || 0,
        teacher_note: form.teacher_note,
      })
      await fetchData()
      setReviewForms(prev => { const n = { ...prev }; delete n[answerId]; return n })
    } catch {
      /* 保留表单，便于重试 */
    } finally {
      setReviewSaving(prev => ({ ...prev, [answerId]: false }))
    }
  }

  const handleGeneratePackage = async (answerId: number) => {
    setPackageLoading(prev => ({ ...prev, [answerId]: true }))
    try {
      const data = await apiSend<ReviewPackage>(`/api/objective-submissions/${answerId}/review-package`, 'POST')
      setReviewPackages(prev => ({ ...prev, [answerId]: data }))
      setExpandedPackage(answerId)
    } catch {
      /* 生成失败，不展开 */
    } finally {
      setPackageLoading(prev => ({ ...prev, [answerId]: false }))
    }
  }

  const handleLoadPackage = async (answerId: number) => {
    if (reviewPackages[answerId] !== undefined) {
      setExpandedPackage(expandedPackage === answerId ? null : answerId)
      return
    }
    setPackageLoading(prev => ({ ...prev, [answerId]: true }))
    try {
      const data = await apiGet<ReviewPackage>(`/api/objective-submissions/${answerId}/review-package`)
      setReviewPackages(prev => ({ ...prev, [answerId]: data }))
      setExpandedPackage(answerId)
    } catch {
      // 尚未生成复习包（404）等：标记为 null，展开后显示生成入口
      setReviewPackages(prev => ({ ...prev, [answerId]: null }))
      setExpandedPackage(expandedPackage === answerId ? null : answerId)
    } finally {
      setPackageLoading(prev => ({ ...prev, [answerId]: false }))
    }
  }

  if (loading) return (
    <div className="py-12 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full">
      <span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...
    </div>
  )
  if (!hw) return (
    <div className="card p-10 text-center text-danger text-[13px]">作业不存在</div>
  )

  const summary = results?.summary

  return (
    <div className="space-y-6">
      {/* 作业头部卡 */}
      <HomeworkHeader
        hw={hw}
        hwId={hwId}
        copied={copied}
        onCopyLink={copyLink}
        onGoReports={() => router.push(`/objective-homeworks/${hwId}/reports`)}
        onUpdateStatus={updateStatus}
      />

      {/* 结果统计 - 5 KPI 卡 */}
      {summary && summary.submitted_count > 0 ? (
        <HomeworkKpiCards summary={summary} />
      ) : null}

      {/* 二、学生提交结果列表 */}
      {results && (
        <SubmissionsTable
          students={results.students}
          selectedStudent={selectedStudent}
          onToggleStudent={id => setSelectedStudent(selectedStudent === id ? null : id)}
        />
      )}

      {/* 未提交学生 */}
      {results && results.unsubmittedStudents && results.unsubmittedStudents.length > 0 && (
        <UnsubmittedStudents students={results.unsubmittedStudents} />
      )}

      {/* 六、学生个人详情 */}
      {selectedStudent && results && (
        (() => {
          const student = results.students.find(s => s.id === selectedStudent)
          if (!student) return null
          return (
            <StudentDetail
              student={student}
              reviewForms={reviewForms}
              reviewSaving={reviewSaving}
              reviewPackages={reviewPackages}
              packageLoading={packageLoading}
              expandedPackage={expandedPackage}
              onClose={() => setSelectedStudent(null)}
              onInitReviewForm={initReviewForm}
              onLoadPackage={handleLoadPackage}
              onGeneratePackage={handleGeneratePackage}
              onSetReviewForms={setReviewForms}
              onReviewSave={handleReviewSave}
              onSetExpandedPackage={setExpandedPackage}
            />
          )
        })()
      )}

      {/* 三、每题统计 */}
      {results && results.perQuestion.length > 0 && (
        <PerQuestionTable perQuestion={results.perQuestion} />
      )}

      {/* 四、高频错题排行 */}
      {results && results.topWrongQuestions.length > 0 && (
        <TopWrongQuestions topWrongQuestions={results.topWrongQuestions} />
      )}

      {/* 五、薄弱知识点统计 */}
      {results && results.weakKnowledgePoints.length > 0 && (
        <WeakKnowledgePoints weakKnowledgePoints={results.weakKnowledgePoints} />
      )}

      {/* 题目列表 */}
      <QuestionList questions={hw.questions} />
    </div>
  )
}
