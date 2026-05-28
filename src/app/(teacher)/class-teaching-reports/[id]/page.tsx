'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import { AIBlock, useToast, useConfirm } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface TeachingReport {
  id: number
  class_id: number
  class_name: string
  subject: string
  report_scope: string
  start_date: string
  end_date: string
  source_data_json: string
  ai_result_json: string
  content: string
  status: string
  created_at: string
  reviewed_at: string
}

interface AiResult {
  overallSummary: string
  keyWeakPoints: { knowledgePoint: string; reason: string; teachingSuggestion: string }[]
  recommendedQuestionsToReview: { questionNo: string; reason: string; teachingApproach: string }[]
  commonErrorReasons: { errorReason: string; explanation: string; intervention: string }[]
  studentsToFollowUp: { studentName: string; reason: string; suggestedAction: string }[]
  nextClassPlan: string
  homeworkSuggestion: string
  teacherActionList: string[]
}

export default function ClassTeachingReportDetailPage() {
  const params = useParams()
  const toast = useToast()
  const confirm = useConfirm()
  const { data: report, loading, error: loadError, setData: setReport } = useApi<TeachingReport>(
    params.id ? `/api/class-teaching-reports/${params.id}` : null,
  )
  const [regenerating, setRegenerating] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [viewMode, setViewMode] = useState<'structured' | 'markdown'>('structured')

  let aiResult: AiResult | null = null
  if (report?.ai_result_json) {
    try {
      aiResult = JSON.parse(report.ai_result_json)
    } catch {
      // ignore parse error
    }
  }

  const handleRegenerate = async () => {
    if (!(await confirm({ message: '确定要重新生成此报告吗？', danger: true }))) return
    setRegenerating(true)
    try {
      const result = await apiSend<TeachingReport>(
        `/api/class-teaching-reports/${params.id}/regenerate`,
        'POST',
      )
      setReport(result)
    } catch (err) {
      toast(errorMessage(err, '重新生成失败'), 'error')
    } finally {
      setRegenerating(false)
    }
  }

  const handleToggleStatus = async () => {
    if (!report) return
    setUpdating(true)
    try {
      const newStatus = report.status === 'draft' ? 'reviewed' : 'draft'
      const result = await apiSend<TeachingReport>(
        `/api/class-teaching-reports/${params.id}`,
        'PUT',
        { status: newStatus },
      )
      setReport(result)
    } catch (err) {
      toast(errorMessage(err, '更新失败'), 'error')
    } finally {
      setUpdating(false)
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <div className="py-12 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        </div>
      </main>
    )
  }

  if (loadError || !report) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <a href="/class-teaching-reports" className="text-teacher-fg hover:text-info text-sm font-medium">
            &larr; 返回报告列表
          </a>
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4 mt-4">
            <p className="text-danger">{loadError || '未找到报告'}</p>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* Back link */}
        <a href="/class-teaching-reports" className="text-teacher-fg hover:text-info text-sm font-medium">
          &larr; 返回报告列表
        </a>

        {/* Report header */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mt-4 mb-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className={`text-xs px-2 py-0.5 rounded-full ${
                  report.status === 'draft' ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'
                }`}>
                  {report.status === 'draft' ? '草稿' : '已审核'}
                </span>
                {report.subject && (
                  <span className="text-xs px-2 py-0.5 bg-info-soft text-info rounded-full">
                    {report.subject}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold text-n-900">{report.class_name} - 教学建议报告</h1>
              <p className="text-sm text-n-500 mt-1">
                分析周期: {report.start_date} 至 {report.end_date}
              </p>
              <p className="text-xs text-n-400 mt-1">创建: {report.created_at}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleToggleStatus}
                disabled={updating}
                className={`px-4 py-2 text-sm font-medium rounded-md ${
                  report.status === 'draft'
                    ? 'bg-success text-white hover:opacity-90'
                    : 'bg-warning text-white hover:opacity-90'
                } disabled:bg-n-300 disabled:cursor-not-allowed`}
              >
                {updating ? '更新中...' : report.status === 'draft' ? '标记为已审核' : '恢复为草稿'}
              </button>
              <button
                onClick={handleRegenerate}
                disabled={regenerating}
                className="px-4 py-2 bg-ai text-white text-sm font-medium rounded-md hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
              >
                {regenerating ? '重新生成中...' : '重新生成'}
              </button>
            </div>
          </div>
        </div>

        {/* View mode toggle */}
        <div className="flex gap-2 mb-4">
          <button
            onClick={() => setViewMode('structured')}
            className={`px-4 py-2 rounded-md text-sm font-medium ${
              viewMode === 'structured' ? 'bg-teacher text-white' : 'bg-white text-n-600 border border-n-200'
            }`}
          >
            结构化视图
          </button>
          <button
            onClick={() => setViewMode('markdown')}
            className={`px-4 py-2 rounded-md text-sm font-medium ${
              viewMode === 'markdown' ? 'bg-teacher text-white' : 'bg-white text-n-600 border border-n-200'
            }`}
          >
            文本视图
          </button>
        </div>

        {viewMode === 'markdown' ? (
          /* Markdown view */
          <div className="bg-white rounded-lg border border-n-200 p-6">
            <div className="prose prose-sm max-w-none whitespace-pre-wrap text-n-800">
              {report.content}
            </div>
          </div>
        ) : (
          /* Structured view */
          aiResult && (
            <div className="space-y-6">
              {/* AI banner */}
              <AIBlock title="AI 教学诊断报告" subtitle="基于本次作业批改结果自动生成，请审阅后采纳">
                {aiResult.overallSummary ? (
                  <p className="text-n-800 leading-relaxed">{aiResult.overallSummary}</p>
                ) : (
                  <p className="text-n-500">以下为 AI 分项分析，包含薄弱知识点、错因、关注学生、教学建议等。</p>
                )}
              </AIBlock>

              {/* Key weak points */}
              {aiResult.keyWeakPoints && aiResult.keyWeakPoints.length > 0 && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">薄弱知识点分析</h2>
                  <div className="space-y-4">
                    {aiResult.keyWeakPoints.map((wp, i) => (
                      <div key={i} className="p-4 bg-danger-soft rounded-lg border border-danger/30">
                        <p className="text-sm font-medium text-n-900">{wp.knowledgePoint}</p>
                        <p className="text-xs text-n-600 mt-1">原因: {wp.reason}</p>
                        <p className="text-xs text-teacher-fg mt-1">建议: {wp.teachingSuggestion}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recommended questions */}
              {aiResult.recommendedQuestionsToReview && aiResult.recommendedQuestionsToReview.length > 0 && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">推荐复习题目</h2>
                  <div className="space-y-3">
                    {aiResult.recommendedQuestionsToReview.map((q, i) => (
                      <div key={i} className="p-3 bg-warning-soft rounded-lg border border-warning/30">
                        <p className="text-sm font-medium text-n-900">{q.questionNo}</p>
                        <p className="text-xs text-n-600 mt-1">原因: {q.reason}</p>
                        <p className="text-xs text-teacher-fg mt-1">教学方法: {q.teachingApproach}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Common error reasons */}
              {aiResult.commonErrorReasons && aiResult.commonErrorReasons.length > 0 && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">常见错因及干预</h2>
                  <div className="space-y-3">
                    {aiResult.commonErrorReasons.map((er, i) => (
                      <div key={i} className="p-3 bg-warning-soft rounded-lg border border-warning/30">
                        <p className="text-sm font-medium text-n-900">{er.errorReason}</p>
                        <p className="text-xs text-n-600 mt-1">表现: {er.explanation}</p>
                        <p className="text-xs text-teacher-fg mt-1">干预: {er.intervention}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Students to follow up */}
              {aiResult.studentsToFollowUp && aiResult.studentsToFollowUp.length > 0 && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">需要关注的学生</h2>
                  <div className="space-y-3">
                    {aiResult.studentsToFollowUp.map((s, i) => (
                      <div key={i} className="p-3 bg-ai-soft rounded-lg border border-ai/30">
                        <p className="text-sm font-medium text-n-900">{s.studentName}</p>
                        <p className="text-xs text-n-600 mt-1">原因: {s.reason}</p>
                        <p className="text-xs text-teacher-fg mt-1">建议: {s.suggestedAction}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Next class plan */}
              {aiResult.nextClassPlan && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">下一节课计划</h2>
                  <p className="text-sm text-n-800">{aiResult.nextClassPlan}</p>
                </div>
              )}

              {/* Homework suggestion */}
              {aiResult.homeworkSuggestion && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">作业建议</h2>
                  <p className="text-sm text-n-800">{aiResult.homeworkSuggestion}</p>
                </div>
              )}

              {/* Teacher action list */}
              {aiResult.teacherActionList && aiResult.teacherActionList.length > 0 && (
                <div className="bg-white rounded-lg border border-n-200 p-6">
                  <h2 className="text-lg font-bold text-n-900 mb-3">教师行动清单</h2>
                  <div className="space-y-2">
                    {aiResult.teacherActionList.map((action, i) => (
                      <div key={i} className="flex items-center gap-3 p-2 bg-info-soft rounded-lg">
                        <span className="text-teacher-fg font-bold text-sm">{i + 1}.</span>
                        <p className="text-sm text-n-800">{action}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        )}
      </div>
    </main>
  )
}
