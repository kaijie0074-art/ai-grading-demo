'use client'

import { useState, useEffect } from 'react'
import { renderMarkdown, useConfirm } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ParentReport {
  id: number
  student_name: string
  record_ids: number[]
  period: string
  ai_draft: string
  final_content: string
  status: string
  created_at: string
  updated_at: string
  sent_at: string | null
  sent_by: string | null
  homework_id: number | null
  source_data_json: string | null
  share_token: string | null
  // Feature ③: 家长反馈通道
  parent_viewed_at?: string | null
  parent_feedback?: string | null
  parent_feedback_at?: string | null
  teacher_reply?: string | null
  teacher_reply_at?: string | null
  // Feature ④: 报告送达通知
  delivery_method?: string | null
  delivery_attempted_at?: string | null
  delivery_success?: number | null
  delivery_error?: string | null
  // P6-C: 家长邮箱（联表查的）
  parent_email?: string | null
}

export default function ParentReportDetailPage({ params }: { params: { id: string } }) {
  const confirm = useConfirm()
  const { data: reportData, loading, error: loadError, refetch, setData: setReport } =
    useApi<ParentReport>(`/api/parent-reports/${params.id}`)
  const report = reportData ?? null
  const [finalContent, setFinalContent] = useState('')
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [error, setError] = useState('')
  const [showUnlockConfirm, setShowUnlockConfirm] = useState(false)
  // Feature ③: 教师回复家长留言
  const [replyText, setReplyText] = useState('')
  const [replying, setReplying] = useState(false)
  const [replyError, setReplyError] = useState('')
  // Feature ④: 重新发送邮件
  const [resending, setResending] = useState(false)
  const [resendNotice, setResendNotice] = useState('')
  // P6-C: 首次发送邮件（status: finalized → sent）
  const [sending, setSending] = useState(false)
  const [sendNotice, setSendNotice] = useState('')

  // 报告加载/刷新后，同步编辑区的最终版本内容
  useEffect(() => {
    if (reportData) setFinalContent(reportData.final_content || '')
  }, [reportData])

  const handleSave = async () => {
    if (!report) return
    setSaving(true)
    setError('')
    try {
      const data = await apiSend<ParentReport>(`/api/parent-reports/${report.id}`, 'PUT', {
        final_content: finalContent,
      })
      setReport(data)
    } catch (err) {
      setError(errorMessage(err, '保存失败，请稍后重试'))
    } finally {
      setSaving(false)
    }
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(finalContent).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  const handleFinalize = async () => {
    if (!report) return
    if (!(await confirm({ message: '确定要标记为已审核吗？审核后将无法直接编辑。' }))) return
    setSaving(true)
    setError('')
    try {
      const data = await apiSend<ParentReport>(`/api/parent-reports/${report.id}`, 'PUT', {
        final_content: finalContent,
        status: 'finalized',
      })
      setReport(data)
    } catch (err) {
      setError(errorMessage(err, '审核失败，请稍后重试'))
    } finally {
      setSaving(false)
    }
  }

  const handleUnlock = () => {
    setShowUnlockConfirm(false)
    if (!report) return
    apiSend<ParentReport>(`/api/parent-reports/${report.id}`, 'PUT', { status: 'draft' })
      .then(data => {
        setReport(data)
      })
      .catch((err: unknown) => {
        setError(errorMessage(err, '解锁失败'))
      })
  }

  const handlePrint = () => {
    window.print()
  }

  // P6-C: 首次发送邮件给家长（finalized → sent，触发 mail.ts）
  const handleSendEmail = async () => {
    if (!report) return
    if (!report.parent_email) {
      setSendNotice('该学生未填家长邮箱，请先去"学生管理"补充')
      return
    }
    if (!(await confirm({ message: `确认将周报发送到家长邮箱「${report.parent_email}」？` }))) return
    setSending(true)
    setSendNotice('')
    try {
      await apiSend(`/api/parent-reports/${report.id}`, 'PUT', { status: 'sent', action: 'send' })
      refetch()
      setSendNotice('已触发发送，请下方查看送达状态')
    } catch (err) {
      setSendNotice(errorMessage(err, '发送失败'))
    } finally {
      setSending(false)
    }
  }

  // Feature ④: 重新发送邮件给家长
  const handleResendEmail = async () => {
    if (!report) return
    setResending(true)
    setResendNotice('')
    try {
      const data = await apiSend<{
        ok?: boolean
        error?: string
        delivery_method?: string | null
        delivery_attempted_at?: string | null
        delivery_success?: number | null
        delivery_error?: string | null
      }>(`/api/parent-reports/${report.id}/resend-email`, 'POST')
      setReport({
        ...report,
        delivery_method: data.delivery_method ?? report.delivery_method,
        delivery_attempted_at: data.delivery_attempted_at ?? report.delivery_attempted_at,
        delivery_success: data.delivery_success ?? report.delivery_success,
        delivery_error: data.delivery_error ?? report.delivery_error,
      })
      setResendNotice(data.ok ? '邮件已重新发送' : (data.error || '发送失败'))
    } catch (err) {
      setResendNotice(errorMessage(err, '发送失败'))
    } finally {
      setResending(false)
    }
  }

  // Feature ③: 提交对家长留言的回复
  const handleSubmitReply = async () => {
    if (!report) return
    const text = replyText.trim()
    if (!text) { setReplyError('请填写回复内容'); return }
    if (text.length > 500) { setReplyError('回复不能超过 500 字'); return }
    setReplying(true)
    setReplyError('')
    try {
      const data = await apiSend<{ teacher_reply: string; teacher_reply_at: string }>(
        `/api/parent-reports/${report.id}/reply`,
        'POST',
        { reply: text },
      )
      setReport({ ...report, teacher_reply: data.teacher_reply, teacher_reply_at: data.teacher_reply_at })
      setReplyText('')
    } catch (err) {
      setReplyError(errorMessage(err, '回复失败'))
    } finally {
      setReplying(false)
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

  if (loadError && !report) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4">
            <p className="text-danger">{loadError}</p>
          </div>
          <div className="mt-4 text-center">
            <a href="/parent-reports" className="text-teacher-fg hover:text-info">返回列表</a>
          </div>
        </div>
      </main>
    )
  }

  if (!report) return null

  const isFinalized = report.status === 'finalized'
  const isSent = report.status === 'sent'
  const displayContent = finalContent || report.ai_draft || '暂无内容'

  // 解析结构化数据
  let sourceData: Record<string, unknown> | null = null
  if (report.source_data_json) {
    try { sourceData = JSON.parse(report.source_data_json) } catch { /* ignore */ }
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* 顶部操作栏 - 打印时隐藏 */}
        <div className="no-print mb-6">
          <a href="/parent-reports" className="text-teacher-fg hover:text-info text-sm font-medium">
            ← 返回列表
          </a>
          <div className="mt-2 flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-n-900">{report.student_name} 的家长周报</h1>
              <p className="text-n-600 mt-1">报告周期：{report.period}</p>
            </div>
            <div className="flex items-center gap-3">
              <span className={`px-3 py-1 rounded-full text-sm font-medium ${
                isSent ? 'bg-info-soft text-info' :
                isFinalized ? 'bg-success-soft text-success' :
                'bg-warning-soft text-warning'
              }`}>
                {isSent ? '📨 已发送' : isFinalized ? '已审核' : '待审核'}
              </span>
              <button
                onClick={handlePrint}
                className="px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm font-medium"
              >
                导出 PDF
              </button>
              {report.share_token && (
                <button
                  onClick={() => {
                    const url = `${window.location.origin}/p/report/${report.share_token}`
                    navigator.clipboard.writeText(url).then(() => {
                      setCopiedLink(true)
                      setTimeout(() => setCopiedLink(false), 2000)
                    })
                  }}
                  className="px-4 py-2 bg-success text-white rounded-lg hover:opacity-90 text-sm font-medium"
                >
                  {copiedLink ? '已复制链接' : '复制家长链接'}
                </button>
              )}
              {/* P6-C: 邮件发送入口（仅 finalized 且未 sent 时显示） */}
              {isFinalized && !isSent && (
                <button
                  onClick={handleSendEmail}
                  disabled={sending || !report.parent_email}
                  title={!report.parent_email ? '该学生未填家长邮箱' : `发送到 ${report.parent_email}`}
                  className="px-4 py-2 bg-ai text-white rounded-lg hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium"
                >
                  {sending ? '发送中...' : '📧 发送到家长邮箱'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 错误提示 */}
        {error && (
          <div className="no-print bg-danger-soft border border-danger/30 rounded-md p-4 mb-6">
            <p className="text-danger">{error}</p>
            <button onClick={() => setError('')} className="text-danger hover:text-danger text-sm mt-1">关闭</button>
          </div>
        )}

        {/* P6-C: 发送邮件结果 / 邮箱缺失提示 */}
        {sendNotice && (
          <div className="no-print bg-info-soft border border-teacher/30 rounded-md p-3 mb-4 text-sm text-teacher-fg">
            {sendNotice}
            <button onClick={() => setSendNotice('')} className="float-right hover:text-info">关闭</button>
          </div>
        )}
        {isFinalized && !isSent && !report.parent_email && (
          <div className="no-print bg-warning-soft border border-warning/30 rounded-md p-3 mb-4 text-sm text-warning">
            ⚠️ 该学生未填家长邮箱，无法通过邮件发送。
            <a href="/students" className="ml-2 underline hover:text-warning">去补邮箱</a>
          </div>
        )}

        {/* A4 周报预览 */}
        <div className="print-a4 bg-white rounded-lg border border-n-200 p-8 mb-6">
          <div className="text-center mb-6 border-b pb-4">
            <h2 className="text-xl font-bold text-n-900">家长周报</h2>
            <p className="text-sm text-n-500 mt-1">{report.period}</p>
          </div>

          <div className="mb-4 text-sm text-n-600">
            <p><strong>学生姓名：</strong>{report.student_name}</p>
            <p><strong>生成时间：</strong>{new Date(report.created_at).toLocaleString('zh-CN')}</p>
          </div>

          {/* 结构化数据展示 */}
          {sourceData && typeof sourceData === 'object' && (sourceData.summary || sourceData.fullText) ? (
            <div className="space-y-4">
              {typeof sourceData.summary === 'string' && sourceData.summary && (
                <div>
                  <h3 className="font-bold text-n-800 mb-1">本次作业完成情况</h3>
                  <p className="text-n-700 leading-relaxed">{sourceData.summary}</p>
                </div>
              )}
              {typeof sourceData.progress === 'string' && sourceData.progress && (
                <div>
                  <h3 className="font-bold text-n-800 mb-1">孩子的主要表现</h3>
                  <p className="text-n-700 leading-relaxed">{sourceData.progress}</p>
                </div>
              )}
              {typeof sourceData.problems === 'string' && sourceData.problems && (
                <div>
                  <h3 className="font-bold text-n-800 mb-1">暴露出的主要问题</h3>
                  <p className="text-n-700 leading-relaxed">{sourceData.problems}</p>
                </div>
              )}
              {typeof sourceData.actions === 'string' && sourceData.actions && (
                <div>
                  <h3 className="font-bold text-n-800 mb-1">后续训练建议</h3>
                  <p className="text-n-700 leading-relaxed">{sourceData.actions}</p>
                </div>
              )}
              {typeof sourceData.parentSuggestion === 'string' && sourceData.parentSuggestion && (
                <div>
                  <h3 className="font-bold text-n-800 mb-1">家长配合建议</h3>
                  <p className="text-n-700 leading-relaxed">{sourceData.parentSuggestion}</p>
                </div>
              )}
              {/* fullText fallback */}
              {!sourceData.summary && !sourceData.progress && !sourceData.problems && typeof sourceData.fullText === 'string' && (
                <div className="text-n-700 whitespace-pre-wrap leading-relaxed">{sourceData.fullText}</div>
              )}
            </div>
          ) : (
            /* 完整正文展示 —— 渲染简易 markdown */
            <div className="text-n-800 leading-relaxed">
              {renderMarkdown(displayContent)}
            </div>
          )}
        </div>

        {/* 编辑区域 - 打印时隐藏 */}
        <div className="no-print bg-white rounded-lg border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4 pb-2 border-b">
            {isFinalized ? '最终版本（已锁定）' : '编辑最终版本'}
          </h2>
          {isFinalized ? (
            <div>
              <div className="text-n-800 leading-relaxed bg-success-soft p-4 rounded min-h-[200px]">
                {renderMarkdown(finalContent)}
              </div>
              <div className="mt-3 text-center">
                <button onClick={() => setShowUnlockConfirm(true)} className="text-sm text-warning hover:text-warning">
                  解锁编辑
                </button>
              </div>
            </div>
          ) : (
            <textarea
              value={finalContent}
              onChange={(e) => setFinalContent(e.target.value)}
              className="w-full h-48 px-4 py-3 border border-n-300 rounded-md outline-none focus:border-teacher leading-relaxed"
              placeholder="编辑最终版本..."
            />
          )}
        </div>

        {/* Feature ④: 送达状态卡 - 仅当尝试过送达时展示 */}
        {report.delivery_attempted_at ? (
          <div className="no-print bg-white rounded-lg border border-n-200 p-6 mb-6">
            <h2 className="text-lg font-bold text-n-900 mb-3 pb-2 border-b">送达状态</h2>
            {report.delivery_method === 'email' && report.delivery_success === 1 ? (
              <div className="flex items-start gap-2 text-sm">
                <span className="text-success font-medium">✓ 已通过邮件送达</span>
                {report.delivery_attempted_at && (
                  <span className="text-n-500">· {report.delivery_attempted_at.replace('T', ' ').slice(0, 16)}</span>
                )}
              </div>
            ) : report.delivery_method === 'email' && report.delivery_success === 0 ? (
              <div>
                <div className="flex items-start gap-2 text-sm flex-wrap">
                  <span className="text-danger font-medium">✗ 邮件发送失败</span>
                  {report.delivery_attempted_at && (
                    <span className="text-n-500">· {report.delivery_attempted_at.replace('T', ' ').slice(0, 16)}</span>
                  )}
                </div>
                {report.delivery_error && (
                  <p className="text-xs text-danger mt-2 leading-relaxed bg-danger-soft/50 px-3 py-2 rounded border border-danger/20">
                    错误：{report.delivery_error}
                  </p>
                )}
                <div className="mt-3 flex items-center gap-3">
                  <button
                    onClick={handleResendEmail}
                    disabled={resending}
                    className="px-3 py-1.5 bg-teacher text-white text-sm font-medium rounded-md hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                  >
                    {resending ? '发送中...' : '重新发送'}
                  </button>
                  {resendNotice && <span className="text-xs text-n-500">{resendNotice}</span>}
                </div>
              </div>
            ) : report.delivery_method === 'manual' ? (
              <div>
                <div className="flex items-start gap-2 text-sm flex-wrap">
                  <span className="text-warning font-medium">⚠ 未填家长邮箱，请手动发送</span>
                  {report.delivery_attempted_at && (
                    <span className="text-n-500">· {report.delivery_attempted_at.replace('T', ' ').slice(0, 16)}</span>
                  )}
                </div>
                <p className="text-xs text-n-500 mt-2">
                  请在<a href="/students" className="text-teacher-fg hover:text-info underline mx-1">学生管理</a>
                  补充该学生的家长邮箱后，点击下方"重新发送"。
                </p>
                <div className="mt-3 flex items-center gap-3">
                  <button
                    onClick={handleResendEmail}
                    disabled={resending}
                    className="px-3 py-1.5 bg-teacher text-white text-sm font-medium rounded-md hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                  >
                    {resending ? '发送中...' : '重新发送'}
                  </button>
                  {resendNotice && <span className="text-xs text-n-500">{resendNotice}</span>}
                </div>
              </div>
            ) : (
              <p className="text-sm text-n-500">送达状态未知</p>
            )}
          </div>
        ) : null}

        {/* Feature ③: 家长留言卡片 */}
        <div className="no-print bg-white rounded-lg border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4 pb-2 border-b inline-flex items-center gap-2">
            家长留言
            {report.parent_viewed_at ? (
              <span className="chip bg-info-soft text-info text-xs">家长已看 · {report.parent_viewed_at.replace('T', ' ').slice(0, 16)}</span>
            ) : null}
          </h2>

          {!report.parent_feedback ? (
            <p className="text-sm text-n-400">家长还未留言</p>
          ) : (
            <>
              <div className="bg-parent-soft/40 rounded-md border border-parent/15 px-4 py-3">
                <div className="text-xs text-n-500 mb-1">
                  {report.student_name} 的家长
                  {report.parent_feedback_at ? <span className="ml-1 text-n-400">· {report.parent_feedback_at.replace('T', ' ').slice(0, 16)}</span> : null}
                </div>
                <p className="text-sm text-n-800 leading-relaxed whitespace-pre-wrap">{report.parent_feedback}</p>
              </div>

              {/* 老师回复区：已回复显示锁定卡；未回复显示 textarea */}
              <div className="mt-4">
                {report.teacher_reply ? (
                  <div className="bg-success-soft/60 rounded-md border border-success/20 px-4 py-3">
                    <div className="text-xs text-n-500 mb-1 inline-flex items-center gap-1">
                      <span className="text-success font-medium">老师已回复</span>
                      {report.teacher_reply_at ? <span className="text-n-400">· {report.teacher_reply_at.replace('T', ' ').slice(0, 16)}</span> : null}
                    </div>
                    <p className="text-sm text-n-800 leading-relaxed whitespace-pre-wrap">{report.teacher_reply}</p>
                  </div>
                ) : (
                  <div>
                    <label className="block text-sm font-medium text-n-700 mb-1.5">回复家长</label>
                    <textarea
                      value={replyText}
                      onChange={(e) => { setReplyText(e.target.value); if (replyError) setReplyError('') }}
                      rows={3}
                      maxLength={500}
                      placeholder="简单回复一句即可（1-500 字）"
                      className="w-full px-3 py-2 border border-n-300 rounded-md text-sm outline-none focus:border-teacher leading-relaxed"
                    />
                    <div className="mt-1 flex items-center justify-between text-xs text-n-400">
                      <span>{replyError ? <span className="text-danger">{replyError}</span> : '回复后家长在报告页可看到'}</span>
                      <span className="tabular">{replyText.length}/500</span>
                    </div>
                    <div className="mt-2">
                      <button
                        onClick={handleSubmitReply}
                        disabled={replying || !replyText.trim()}
                        className="px-4 py-2 bg-teacher text-white text-sm font-medium rounded-md hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                      >
                        {replying ? '回复中...' : '回复'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* 操作按钮 - 打印时隐藏 */}
        <div className="no-print mt-6 flex items-center justify-center gap-4">
          {isSent ? (
            <div className="flex flex-col items-center gap-1">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 bg-info-soft text-info rounded-full text-sm font-medium">📨 已发送</span>
                {report.sent_at && (
                  <span className="text-sm text-n-500">
                    {new Date(report.sent_at).toLocaleString('zh-CN')}
                    {report.sent_by && ` · ${report.sent_by}`}
                  </span>
                )}
              </div>
              {/* 邮件送达成功提示 */}
              {report.delivery_success === 1 && report.parent_email && (
                <p className="text-xs text-success">✓ 已通过邮件送达 {report.parent_email}</p>
              )}
              {report.delivery_success === 0 && (
                <p className="text-xs text-danger">✗ 邮件未送达，请查看下方"送达状态"重试</p>
              )}
            </div>
          ) : (
            <>
              {!isFinalized && (
                <button onClick={handleSave} disabled={saving}
                  className="px-6 py-2 bg-teacher text-white font-medium rounded-md hover:bg-teacher-fg disabled:bg-n-300 disabled:cursor-not-allowed">
                  {saving ? '保存中...' : '保存'}
                </button>
              )}
              <button onClick={handleCopy}
                className="px-6 py-2 bg-success text-white font-medium rounded-md hover:opacity-90">
                {copied ? '已复制' : '复制正文'}
              </button>
              {!isFinalized && (
                <button onClick={handleFinalize} disabled={saving}
                  className="px-6 py-2 bg-ai text-white font-medium rounded-md hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed">
                  {saving ? '审核中...' : '标记为已审核'}
                </button>
              )}
            </>
          )}
        </div>

        {/* 解锁确认对话框 */}
        {showUnlockConfirm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg shadow-xl max-w-sm w-full p-6">
              <h3 className="text-lg font-bold text-n-900 mb-3">确认解锁编辑</h3>
              <p className="text-n-600 mb-6">解锁后报告状态将变为待审核，可以继续编辑。确定要解锁吗？</p>
              <div className="flex gap-3">
                <button onClick={() => setShowUnlockConfirm(false)}
                  className="flex-1 px-4 py-2 border border-n-300 text-n-700 rounded-md hover:bg-n-50">取消</button>
                <button onClick={handleUnlock}
                  className="flex-1 px-4 py-2 bg-warning text-white rounded-md hover:opacity-90">确认解锁</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
