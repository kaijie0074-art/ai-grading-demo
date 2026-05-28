'use client'

import { useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { renderMarkdown, useConfirm } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ReportItem {
  id: number
  student_name: string
  submission_id: number
  homework_id: number
  ai_draft: string
  final_content: string
  source_data_json: Record<string, unknown> | null
  status: string
  error_message: string
  total_score: number
  max_score: number
  correct_count: number
  wrong_count: number
  weak_points: string[]
  practice_completed: number
  created_at: string
  updated_at: string
  // P6-C: 家长邮箱（联表给出，用于决定"发送"按钮是否启用）
  parent_email?: string | null
}

interface HomeworkInfo {
  id: number
  title: string
  class_name: string
  subject: string
}

interface HomeworkResponse {
  homework?: HomeworkInfo & { submissions?: unknown[] }
  submissions?: unknown[]
  [key: string]: unknown
}

export default function HomeworkReportsPage() {
  const params = useParams()
  const router = useRouter()
  const confirm = useConfirm()
  const homeworkId = params.id as string

  const { data: hwData, loading: hwLoading } = useApi<HomeworkResponse>(`/api/objective-homeworks/${homeworkId}`)
  const { data: reports = [], loading: reportsLoading, refetch: refetchReports } =
    useApi<ReportItem[]>(`/api/objective-homeworks/${homeworkId}/generate-reports`)
  const loading = hwLoading || reportsLoading

  const homework: HomeworkInfo | null = hwData ? ((hwData.homework || hwData) as HomeworkInfo) : null
  // P6-E: 单独缓存学生提交数量，未生成周报时给出"已有 N 个学生提交"提示
  // API 返回 { ...hw, questions, submissions }，直接取 submissions.length
  const subs = (hwData?.submissions || hwData?.homework?.submissions || []) as unknown[]
  const submissionCount = Array.isArray(subs) ? subs.length : 0

  const [generating, setGenerating] = useState(false)
  const [resultMessage, setResultMessage] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editContent, setEditContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [copiedId, setCopiedId] = useState<number | null>(null)
  const [viewingId, setViewingId] = useState<number | null>(null)
  // P6-C: 单条发送
  const [sendingId, setSendingId] = useState<number | null>(null)
  const [sendingAll, setSendingAll] = useState(false)

  const handleBatchGenerate = async (forceRegenerate = false) => {
    setGenerating(true)
    setResultMessage('')

    try {
      const data = await apiSend<{ message: string }>(
        `/api/objective-homeworks/${homeworkId}/generate-reports`,
        'POST',
        { force_regenerate: forceRegenerate },
      )
      setResultMessage(data.message)
      refetchReports()
    } catch (err) {
      setResultMessage(`错误: ${errorMessage(err, '请求失败')}`)
    } finally {
      setGenerating(false)
    }
  }

  const handleSave = async (reportId: number) => {
    setSaving(true)
    try {
      await apiSend(`/api/parent-reports/${reportId}`, 'PUT', { final_content: editContent })
      setEditingId(null)
      refetchReports()
    } catch { /* 静默失败 */ } finally {
      setSaving(false)
    }
  }

  // P6-C: 单条触发邮件发送（finalized → sent，触发 mail.ts）
  const handleSendOne = async (reportId: number) => {
    setSendingId(reportId)
    try {
      await apiSend(`/api/parent-reports/${reportId}`, 'PUT', { status: 'sent', action: 'send' })
      setResultMessage('已触发发送，详情请进入周报页查看送达状态')
      refetchReports()
    } catch (err) {
      setResultMessage(`发送失败: ${errorMessage(err, '请稍后重试')}`)
    } finally {
      setSendingId(null)
    }
  }

  // P6-C: 批量发送（所有 finalized 且有家长邮箱的）
  const handleSendAll = async () => {
    const targets = reports.filter(r => r.status === 'finalized' && r.parent_email)
    if (targets.length === 0) {
      setResultMessage('暂无可发送的周报（需先审核 + 学生有家长邮箱）')
      return
    }
    if (!(await confirm({ message: `确认向 ${targets.length} 位家长发送周报邮件？` }))) return
    setSendingAll(true)
    let success = 0
    let failed = 0
    for (const r of targets) {
      try {
        await apiSend(`/api/parent-reports/${r.id}`, 'PUT', { status: 'sent', action: 'send' })
        success++
      } catch {
        failed++
      }
    }
    setResultMessage(`批量发送完成：成功 ${success}，失败 ${failed}`)
    refetchReports()
    setSendingAll(false)
  }

  const handleMarkReviewed = async (reportId: number) => {
    try {
      await apiSend(`/api/parent-reports/${reportId}`, 'PUT', { status: 'finalized' })
      refetchReports()
    } catch { /* 静默失败 */ }
  }

  const handleCopy = (reportId: number, content: string) => {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedId(reportId)
      setTimeout(() => setCopiedId(null), 2000)
    })
  }

  const handleRegenerateOne = async (studentName: string) => {
    setGenerating(true)
    setResultMessage('')
    try {
      const data = await apiSend<{ message: string }>(
        `/api/objective-homeworks/${homeworkId}/generate-reports`,
        'POST',
        { force_regenerate: true },
      )
      setResultMessage(data.message)
      refetchReports()
    } catch {
      setResultMessage('重新生成失败')
    } finally {
      setGenerating(false)
    }
  }

  const statusLabel = (status: string) => {
    switch (status) {
      case 'draft': return { text: '待审核', color: 'bg-warning-soft text-warning' }
      case 'finalized': return { text: '已审核', color: 'bg-success-soft text-success' }
      case 'failed': return { text: '失败', color: 'bg-danger-soft text-danger' }
      case 'sent': return { text: '已发送', color: 'bg-info-soft text-info' }
      default: return { text: status, color: 'bg-n-100 text-n-800' }
    }
  }

  const viewReport = reports.find(r => r.id === viewingId)

  if (loading) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-6xl mx-auto px-4">
          <div className="py-12 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-6xl mx-auto px-4">
        {/* 标题 */}
        <div className="mb-6">
          <button onClick={() => router.push(`/objective-homeworks/${homeworkId}`)} className="text-teacher-fg hover:text-info text-sm font-medium">
            ← 返回作业详情
          </button>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-n-900">批量家长周报</h1>
              {homework && (
                <p className="text-n-600 mt-1">
                  {homework.title} · {homework.class_name}
                </p>
              )}
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => handleBatchGenerate(false)}
                disabled={generating}
                className="px-5 py-2.5 bg-teacher text-white font-medium rounded-lg hover:bg-teacher-fg disabled:bg-n-300 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {generating ? (
                  <><Loader2 size={14} className="animate-spin" /> 生成中（每个学生约 30 秒）...</>
                ) : '批量生成周报'}
              </button>
              <button
                onClick={() => handleBatchGenerate(true)}
                disabled={generating}
                className="px-5 py-2.5 bg-warning text-white font-medium rounded-lg hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {generating ? (
                  <><Loader2 size={14} className="animate-spin" /> 生成中（每个学生约 30 秒）...</>
                ) : '全部重新生成'}
              </button>
              {/* P6-C: 批量发送邮件 */}
              <button
                onClick={handleSendAll}
                disabled={sendingAll || reports.filter(r => r.status === 'finalized' && r.parent_email).length === 0}
                title="向所有已审核 + 有家长邮箱的周报发送邮件"
                className="px-5 py-2.5 bg-ai text-white font-medium rounded-lg hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
              >
                {sendingAll ? '发送中...' : '📧 全部发送'}
              </button>
            </div>
          </div>
        </div>

        {/* 进度/结果提示 */}
        {generating && (
          <div className="bg-info-soft border border-teacher/30 rounded-lg p-4 mb-6">
            <p className="text-info font-medium">正在生成周报，请稍候...</p>
          </div>
        )}
        {resultMessage && !generating && (
          <div className="bg-success-soft border border-success/30 rounded-lg p-4 mb-6">
            <p className="text-success">{resultMessage}</p>
            <button onClick={() => setResultMessage('')} className="text-success hover:text-success text-sm mt-1">关闭</button>
          </div>
        )}

        {/* 学生周报列表 */}
        <div className="bg-white rounded-lg border border-n-200 overflow-hidden">
          <div className="px-4 py-3 bg-n-50 border-b">
            <h2 className="font-bold text-sm text-n-700">学生周报列表</h2>
          </div>
          {reports.length === 0 ? (
            <div className="p-8 text-center text-n-500">
              {submissionCount > 0 ? (
                <>
                  已有 <span className="font-bold text-teacher-fg">{submissionCount}</span> 个学生提交，点击右上角
                  <span className="font-medium text-teacher-fg mx-1">"批量生成周报"</span>
                  生成。
                </>
              ) : (
                <>暂无学生提交数据。学生提交作业后，点击"批量生成周报"开始生成。</>
              )}
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-n-50">
                <tr>
                  <th className="px-4 py-2.5 text-left font-medium text-n-600">学生姓名</th>
                  <th className="px-4 py-2.5 text-center font-medium text-n-600">得分</th>
                  <th className="px-4 py-2.5 text-center font-medium text-n-600">正确率</th>
                  <th className="px-4 py-2.5 text-center font-medium text-n-600">错题数</th>
                  <th className="px-4 py-2.5 text-left font-medium text-n-600">薄弱知识点</th>
                  <th className="px-4 py-2.5 text-center font-medium text-n-600">练习</th>
                  <th className="px-4 py-2.5 text-center font-medium text-n-600">状态</th>
                  <th className="px-4 py-2.5 text-center font-medium text-n-600">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-n-150">
                {reports.map(r => {
                  const sl = statusLabel(r.status)
                  const rate = r.max_score > 0 ? Math.round((r.total_score / r.max_score) * 100) : 0
                  return (
                    <tr key={r.id} className="hover:bg-n-50">
                      <td className="px-4 py-2.5 font-medium text-n-900">{r.student_name}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={rate >= 80 ? 'text-success font-bold' : rate >= 60 ? 'text-warning font-bold' : 'text-danger font-bold'}>
                          {r.total_score}/{r.max_score}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={rate >= 80 ? 'text-success' : rate >= 60 ? 'text-warning' : 'text-danger'}>
                          {rate}%
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center text-danger">{r.wrong_count}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex gap-1 flex-wrap">
                          {r.weak_points.slice(0, 3).map(p => (
                            <span key={p} className="px-2 py-0.5 bg-danger-soft text-danger rounded-full text-xs">{p}</span>
                          ))}
                          {r.weak_points.length === 0 && <span className="text-n-400 text-xs">-</span>}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-center text-n-600">
                        {r.practice_completed > 0 ? `${r.practice_completed}次` : '-'}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${sl.color}`}>{sl.text}</span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-2">
                          {(r.status === 'draft' || r.status === 'finalized') && (
                            <>
                              <button
                                onClick={() => setViewingId(viewingId === r.id ? null : r.id)}
                                className="text-teacher-fg hover:text-info text-xs font-medium"
                              >
                                {viewingId === r.id ? '收起' : '查看'}
                              </button>
                              <button
                                onClick={() => {
                                  setEditingId(editingId === r.id ? null : r.id)
                                  setEditContent(r.final_content || r.ai_draft)
                                }}
                                className="text-success hover:text-success text-xs font-medium"
                              >
                                {editingId === r.id ? '取消' : '编辑'}
                              </button>
                              <button
                                onClick={() => handleCopy(r.id, r.final_content || r.ai_draft)}
                                className="text-ai-fg hover:text-ai-fg text-xs font-medium"
                              >
                                {copiedId === r.id ? '已复制' : '复制'}
                              </button>
                              {r.status === 'draft' && (
                                <button
                                  onClick={() => handleMarkReviewed(r.id)}
                                  className="text-warning hover:text-warning text-xs font-medium"
                                >
                                  审核
                                </button>
                              )}
                              {/* P6-C: 单条发送邮件按钮，仅 finalized + 有邮箱时启用 */}
                              {r.status === 'finalized' && (
                                <button
                                  onClick={() => handleSendOne(r.id)}
                                  disabled={!r.parent_email || sendingId === r.id}
                                  title={!r.parent_email ? '该学生未填家长邮箱' : `发送到 ${r.parent_email}`}
                                  className="text-ai-fg hover:text-ai-fg text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  {sendingId === r.id ? '发送中' : '📧 发送'}
                                </button>
                              )}
                            </>
                          )}
                          {r.status === 'failed' && (
                            <button
                              onClick={() => handleRegenerateOne(r.student_name)}
                              className="text-danger hover:text-danger text-xs font-medium"
                            >
                              重新生成
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* 查看周报详情 */}
        {viewReport && (
          <div className="mt-6 bg-white rounded-lg border border-n-200 p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-n-900">{viewReport.student_name} 的家长周报</h3>
              <button onClick={() => setViewingId(null)} className="text-n-400 hover:text-n-600">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="text-n-800 leading-relaxed bg-n-50 p-4 rounded">
              {renderMarkdown(viewReport.final_content || viewReport.ai_draft || '暂无内容')}
            </div>
          </div>
        )}

        {/* 编辑周报 */}
        {editingId && (() => {
          const report = reports.find(r => r.id === editingId)
          if (!report) return null
          return (
            <div className="mt-6 bg-white rounded-lg border border-n-200 p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-n-900">编辑 {report.student_name} 的周报</h3>
                <button onClick={() => setEditingId(null)} className="text-n-400 hover:text-n-600">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
              <textarea
                value={editContent}
                onChange={e => setEditContent(e.target.value)}
                className="w-full h-64 px-4 py-3 border border-n-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
              />
              <div className="mt-3 flex gap-3">
                <button
                  onClick={() => handleSave(editingId)}
                  disabled={saving}
                  className="px-5 py-2 bg-teacher text-white font-medium rounded-lg hover:bg-teacher-fg disabled:bg-n-300"
                >
                  {saving ? '保存中...' : '保存'}
                </button>
                <button
                  onClick={() => setEditingId(null)}
                  className="px-5 py-2 border border-n-300 text-n-700 rounded-lg hover:bg-n-50"
                >
                  取消
                </button>
              </div>
            </div>
          )
        })()}
      </div>
    </main>
  )
}
