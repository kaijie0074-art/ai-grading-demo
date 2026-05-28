'use client'

import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import { Loader2, ArrowLeft, Download, Share2, AlertCircle, Sparkles, Heart, ThumbsUp, MessageSquare, Check } from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import { Letter } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ReportData {
  id: number
  student_name: string
  period: string
  final_content: string
  status: string
  report_type: string
  created_at: string
  homework_id: number | null
  homework_title: string | null
  subject: string | null
  class_name: string | null
  // Feature ③: 家长反馈通道
  parent_viewed_at?: string | null
  parent_feedback?: string | null
  parent_feedback_at?: string | null
  teacher_reply?: string | null
  teacher_reply_at?: string | null
  sourceData: {
    summary?: string
    progress?: string
    problems?: string
    actions?: string
    parentSuggestion?: string
    fullText?: string
    avgScore?: number
    correctRate?: number
    totalWrong?: number
    weakPoints?: string[]
    practiceCompleted?: number
    practiceTotal?: number
  } | null
}

export default function ParentReportPage() {
  const params = useParams()
  const token = params.token as string

  const { data: report, loading, error, refetch } = useApi<ReportData>(
    `/api/parent-reports/by-token/${token}`,
  )
  // Feature ③: 家长反馈
  // acked 来源：本地 localStorage 标记 + 后端有 parent_feedback（写过留言一定看过）。
  // 仅 parent_viewed_at 不算"显式点过"，所以默认不锁定按钮。
  const [acked, setAcked] = useState(false)
  const [acking, setAcking] = useState(false)
  const [showFeedbackForm, setShowFeedbackForm] = useState(false)
  const [feedbackText, setFeedbackText] = useState('')
  const [submittingFeedback, setSubmittingFeedback] = useState(false)
  const [feedbackError, setFeedbackError] = useState('')

  const ackStorageKey = `ack:report:${token}`

  // 初次进入页面：检查 localStorage 是否已显式确认过
  useEffect(() => {
    if (typeof window === 'undefined') return
    try {
      if (window.localStorage.getItem(ackStorageKey) === '1') setAcked(true)
    } catch { /* ignore quota / privacy mode */ }
  }, [ackStorageKey])

  const handleAck = async () => {
    if (acked || acking) return
    setAcking(true)
    try {
      await apiSend(`/api/parent-reports/by-token/${token}/ack`, 'POST')
      try { window.localStorage.setItem(ackStorageKey, '1') } catch { /* ignore */ }
      setAcked(true)
    } catch { /* 用户可重试 */ } finally {
      setAcking(false)
    }
  }

  const handleSubmitFeedback = async () => {
    const text = feedbackText.trim()
    if (!text) { setFeedbackError('请填写留言内容'); return }
    if (text.length > 500) { setFeedbackError('留言不能超过 500 字'); return }
    setSubmittingFeedback(true)
    setFeedbackError('')
    try {
      await apiSend(`/api/parent-reports/by-token/${token}/feedback`, 'POST', { feedback: text })
      // 刷新报告，让"我的留言"卡片显示
      refetch()
      setShowFeedbackForm(false)
      setFeedbackText('')
    } catch (err) {
      setFeedbackError(errorMessage(err, '提交失败'))
    } finally {
      setSubmittingFeedback(false)
    }
  }

  if (loading) {
    return (
      <MobileFrame>
        <div className="flex-1 flex items-center justify-center pt-32 text-n-400 text-[13px] inline-flex gap-2">
          <Loader2 size={16} className="animate-spin text-parent" /> 加载报告...
        </div>
      </MobileFrame>
    )
  }

  if (error) {
    return (
      <MobileFrame>
        <div className="px-6 pt-20 flex flex-col items-center text-center">
          <AlertCircle size={28} className="text-danger mb-3" />
          <p className="text-[14px] text-danger mb-1 font-medium">{error}</p>
          <p className="text-[12px] text-n-500 mb-5">请向班主任索取最新的报告链接</p>
          <button
            onClick={() => window.location.href = '/p'}
            className="px-5 h-9 rounded-md bg-parent text-white text-[13px]"
          >
            返回登录
          </button>
        </div>
      </MobileFrame>
    )
  }

  if (!report) return null
  const sd = report.sourceData
  const hasStructured = sd && (sd.summary || sd.progress || sd.problems || sd.fullText)
  const reportNo = (report.id ?? 0).toString().padStart(2, '0')

  return (
    <MobileFrame>
      {/* 顶栏 */}
      <header className="px-5 h-12 flex items-center justify-between no-print">
        <button
          onClick={() => window.history.back()}
          className="inline-flex items-center gap-1 text-[12.5px] text-n-500 hover:text-n-700"
        >
          <ArrowLeft size={13} /> 返回
        </button>
        <div className="inline-flex items-center gap-1.5">
          <div className="w-5 h-5 rounded bg-parent text-white flex items-center justify-center text-[10px] font-bold">砺</div>
          <span className="text-[12.5px] text-n-700">砺学 · 家长周报</span>
        </div>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-1 text-[12.5px] text-parent hover:opacity-80"
        >
          <Share2 size={13} />
        </button>
      </header>

      <div className="px-5 pb-12 print-a4">
        {/* 报告头 */}
        <div className="pt-2">
          <div className="text-[11px] text-n-400 font-mono tabular tracking-widest uppercase">
            Weekly Report · No.{reportNo}
          </div>
          <h1 className="mt-2 font-serif text-[28px] font-semibold text-n-900 leading-tight tracking-tight">
            {report.student_name} 同学<br />
            <span className="text-[22px] font-medium">{report.period} 学习周报</span>
          </h1>
          <div className="mt-3 text-[12px] text-n-500 inline-flex flex-wrap gap-x-2 font-mono tabular">
            {report.class_name ? <span>{report.class_name}</span> : null}
            {report.subject ? <><span className="text-n-300">·</span><span>{report.subject}</span></> : null}
            <span className="text-n-300">·</span>
            <span>{report.created_at?.replace('T', ' ').slice(0, 10)}</span>
          </div>
        </div>

        {/* 本周总评（信件式，带引号装饰） */}
        {sd?.summary ? (
          <section className="mt-6 relative">
            <div className="absolute -top-2 -left-1 text-parent/15 text-[42px] font-serif leading-none select-none pointer-events-none">"</div>
            <Letter>
              <div className="font-serif text-[14px] text-parent mb-2 font-medium">本周总评</div>
              <p className="whitespace-pre-line">{sd.summary}</p>
            </Letter>
            <div className="absolute -bottom-6 right-0 text-parent/15 text-[42px] font-serif leading-none select-none pointer-events-none">"</div>
          </section>
        ) : null}

        {/* 数据汇总：3 个大数字（家长视角，强调关键指标）*/}
        {sd && (sd.avgScore !== undefined || sd.correctRate !== undefined || sd.totalWrong !== undefined) ? (
          <section className="mt-8 grid grid-cols-3 gap-3">
            {sd.avgScore !== undefined ? (
              <BigStat label="平均分" value={sd.avgScore} tone="default" />
            ) : null}
            {sd.correctRate !== undefined ? (
              <BigStat
                label="正确率"
                value={sd.correctRate}
                unit="%"
                tone={sd.correctRate >= 80 ? 'success' : sd.correctRate >= 60 ? 'warning' : 'danger'}
              />
            ) : null}
            {sd.totalWrong !== undefined ? (
              <BigStat label="错题数" value={sd.totalWrong} tone="danger" />
            ) : sd.practiceTotal !== undefined ? (
              <BigStat label="练习完成" value={`${sd.practiceCompleted || 0}/${sd.practiceTotal}`} tone="default" />
            ) : null}
          </section>
        ) : null}

        {/* 本周亮点 / 进步 */}
        {sd?.progress ? (
          <ReportSection title="本周亮点" icon="🌟">
            <RichText text={sd.progress} bullet />
          </ReportSection>
        ) : null}

        {/* 待提升 / 问题 */}
        {sd?.problems ? (
          <ReportSection title="待提升" icon="📌">
            <RichText text={sd.problems} />
          </ReportSection>
        ) : null}

        {/* 错题与针对练习 */}
        {sd?.actions ? (
          <ReportSection title="错题与针对练习" icon="📝">
            <RichText text={sd.actions} />
          </ReportSection>
        ) : null}

        {/* 薄弱知识点 */}
        {sd?.weakPoints && sd.weakPoints.length > 0 ? (
          <ReportSection title="薄弱知识点" icon="🔍">
            <div className="flex flex-wrap gap-2 mt-1">
              {sd.weakPoints.map((wp, i) => (
                <span key={i} className="chip bg-warning-soft text-warning">{wp}</span>
              ))}
            </div>
          </ReportSection>
        ) : null}

        {/* 家长配合建议（重点） */}
        {sd?.parentSuggestion ? (
          <section className="mt-8">
            <div className="bg-parent-soft/40 rounded-2xl px-5 py-5 border border-parent/15">
              <Letter author={{ name: '王雪老师', role: '班主任' }}>
                <div className="font-serif text-[14.5px] text-parent mb-3 font-semibold inline-flex items-center gap-1.5">
                  <Heart size={14} /> 老师寄语 · 家长配合建议
                </div>
                <p className="whitespace-pre-line text-[15px] leading-[1.95]">{sd.parentSuggestion}</p>
              </Letter>
            </div>
          </section>
        ) : null}

        {/* fallback: fullText 或 final_content */}
        {!hasStructured ? (
          <section className="mt-6 bg-white rounded-xl border border-n-200 p-5">
            <div className="font-serif text-[14px] text-n-800 leading-[1.85] whitespace-pre-wrap">
              {report.final_content || '暂无内容'}
            </div>
          </section>
        ) : !sd?.summary && !sd?.progress && !sd?.problems && !sd?.actions && sd?.fullText ? (
          <section className="mt-6 bg-white rounded-xl border border-n-200 p-5">
            <div className="font-serif text-[14px] text-n-800 leading-[1.85] whitespace-pre-wrap">{sd.fullText}</div>
          </section>
        ) : null}

        {/* Feature ③: 家长反馈区块 */}
        <section className="no-print mt-10 rounded-2xl border border-parent/15 bg-parent-soft/40 px-5 py-5">
          <div className="font-serif text-[14px] text-parent mb-3 font-semibold">家长反馈</div>

          {/* 已收到按钮 */}
          <button
            onClick={handleAck}
            disabled={acked || acking}
            className={`w-full h-10 rounded-lg text-[13px] font-medium inline-flex items-center justify-center gap-1.5 transition ${
              acked
                ? 'bg-success-soft text-success cursor-default'
                : 'bg-parent text-white hover:opacity-90 disabled:opacity-60'
            }`}
          >
            {acked
              ? <><Check size={14} /> 已确认</>
              : acking
                ? <><Loader2 size={14} className="animate-spin" /> 提交中…</>
                : <><ThumbsUp size={14} /> 已收到 👍</>}
          </button>

          {/* 已留言 → 展示留言卡片；未留言 → 展示"想跟老师说几句"入口 */}
          {report.parent_feedback ? (
            <div className="mt-4 rounded-lg bg-white border border-parent/15 px-4 py-3">
              <div className="text-[11.5px] text-n-500 mb-1.5 inline-flex items-center gap-1">
                <MessageSquare size={11} /> 我已留言
                {report.parent_feedback_at ? (
                  <span className="text-n-400 ml-1">· {report.parent_feedback_at.replace('T', ' ').slice(0, 16)}</span>
                ) : null}
              </div>
              <p className="text-[13.5px] text-n-800 font-serif leading-[1.85] whitespace-pre-line">{report.parent_feedback}</p>
            </div>
          ) : (
            <div className="mt-3">
              {!showFeedbackForm ? (
                <button
                  onClick={() => setShowFeedbackForm(true)}
                  className="text-[12.5px] text-parent hover:underline inline-flex items-center gap-1"
                >
                  ✏️ 给老师留言
                </button>
              ) : (
                <div>
                  <textarea
                    value={feedbackText}
                    onChange={(e) => { setFeedbackText(e.target.value); if (feedbackError) setFeedbackError('') }}
                    rows={3}
                    maxLength={500}
                    placeholder="想跟老师说几句…（1-500 字）"
                    className="w-full px-3 py-2 rounded-lg border border-parent/30 text-[13px] outline-none focus:border-parent leading-relaxed bg-white"
                  />
                  <div className="mt-1 flex items-center justify-between text-[11px] text-n-400">
                    <span>{feedbackError ? <span className="text-danger">{feedbackError}</span> : '老师会看到您的留言并回复'}</span>
                    <span className="tabular">{feedbackText.length}/500</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <button
                      onClick={handleSubmitFeedback}
                      disabled={submittingFeedback || !feedbackText.trim()}
                      className="px-4 h-8 rounded-md bg-parent text-white text-[12.5px] font-medium hover:opacity-90 disabled:opacity-50 inline-flex items-center gap-1"
                    >
                      {submittingFeedback ? <Loader2 size={12} className="animate-spin" /> : null}
                      {submittingFeedback ? '提交中' : '提交留言'}
                    </button>
                    <button
                      onClick={() => { setShowFeedbackForm(false); setFeedbackText(''); setFeedbackError('') }}
                      className="px-3 h-8 rounded-md border border-n-200 text-n-600 text-[12.5px] hover:bg-n-50"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 老师回复 */}
          {report.teacher_reply ? (
            <div className="mt-4">
              <Letter author={{ name: '王雪老师', role: '班主任' }}>
                <div className="font-serif text-[13.5px] text-parent mb-1.5 inline-flex items-center gap-1.5">
                  <Heart size={12} /> 老师回复
                  {report.teacher_reply_at ? (
                    <span className="text-n-400 ml-1 text-[11px]">· {report.teacher_reply_at.replace('T', ' ').slice(0, 16)}</span>
                  ) : null}
                </div>
                <p className="whitespace-pre-line text-[14px] leading-[1.85]">{report.teacher_reply}</p>
              </Letter>
            </div>
          ) : null}
        </section>

        {/* 底部品牌 */}
        <div className="mt-10 text-center text-[11px] text-n-400 inline-flex items-center justify-center gap-1.5 w-full">
          <Sparkles size={11} className="text-ai/60" />
          由砺学教培辅助系统生成 · AI 辅助起草，教师审核确认
        </div>

        {/* 下载按钮，仅屏幕显示 */}
        <button
          onClick={() => window.print()}
          className="no-print mt-6 w-full h-11 rounded-lg border border-parent/40 text-parent text-[13px] font-medium inline-flex items-center justify-center gap-1.5"
        >
          <Download size={14} /> 下载 / 打印 PDF
        </button>
      </div>
    </MobileFrame>
  )
}

function ReportSection({ title, icon, children }: { title: string; icon?: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="font-serif text-[15px] font-semibold text-n-900 mb-2 inline-flex items-center gap-1.5">
        {icon ? <span aria-hidden>{icon}</span> : null} {title}
      </h3>
      <div className="text-[13.5px] text-n-800 leading-[1.85] font-serif">{children}</div>
    </section>
  )
}

function RichText({ text, bullet }: { text: string; bullet?: boolean }) {
  // 简单按换行拆段，bullet 模式每行加圆点
  const lines = text.split(/\n+/).map(l => l.trim()).filter(Boolean)
  if (bullet) {
    return (
      <ul className="space-y-1.5">
        {lines.map((l, i) => (
          <li key={i} className="flex items-start gap-2">
            <span className="w-1 h-1 rounded-full bg-parent shrink-0 mt-2.5" />
            <span>{l}</span>
          </li>
        ))}
      </ul>
    )
  }
  return <p className="whitespace-pre-line">{text}</p>
}

function BigStat({ label, value, unit, tone }: { label: string; value: number | string; unit?: string; tone: 'default' | 'success' | 'warning' | 'danger' }) {
  const c = tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'danger' ? 'text-danger' : 'text-parent'
  const border = tone === 'success' ? 'border-success/30' : tone === 'warning' ? 'border-warning/30' : tone === 'danger' ? 'border-danger/30' : 'border-parent/30'
  return (
    <div className={`text-center bg-white rounded-xl border ${border} px-3 py-4`}>
      <div className="text-[11px] text-n-500 mb-1.5 font-serif">{label}</div>
      <div className={`font-mono font-semibold tabular ${c} leading-none inline-flex items-baseline gap-0.5`}>
        <span className="text-[28px]">{value}</span>
        {unit ? <span className="text-[12px] text-n-400">{unit}</span> : null}
      </div>
    </div>
  )
}
