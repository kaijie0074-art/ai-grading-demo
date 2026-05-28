'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
  FileText, AlertTriangle, Calendar, Plus,
  Sparkles, ChevronRight, ListTodo, BookOpen, BarChart3, Users, Bell, Loader2,
} from 'lucide-react'
import { StatusChip, AIBlock, Avatar, PageHeader } from '@/components/ui'
import TeacherOnboarding from '@/components/teacher/TeacherOnboarding'
import TodayTasks from '@/components/teacher/TodayTasks'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface FollowUpTask {
  id: number
  task_type: string
  title: string
  student_name: string
  class_name: string
  priority: string
  status: string
  suggested_action: string
  created_at: string
}

interface WorkbenchData {
  overview: {
    pendingHomeworkReviews: number
    pendingReportReviews: number
    attentionCount: number
    submissionRate: number
    // Feature ③: 家长留言未回复条数
    pendingFeedbackCount?: number
  }
  actionItems: {
    unreviewedHomeworks: { id: number; title: string; class_name: string; submission_count: number }[]
    pendingReports: { id: number; student_name: string; status: string; created_at: string; report_type: string; class_name: string }[]
  }
  homeworksToDiscuss: { id: number; title: string; class_name: string; submission_count: number; accuracy: number; high_error_question_count: number }[]
  studentsAttention: { student_name: string; class_name: string; class_id: number; accuracy: number; submission_count: number; reasons: string[] }[]
  pendingParentReports: { id: number; student_name: string; report_type: string; status: string; created_at: string; share_token: string; class_name: string }[]
  classWeakPoints: { class_name: string; class_id: number; knowledge_point: string; error_count: number; student_count: number }[]
}

function greeting() {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 13) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

function todayLabel() {
  const d = new Date()
  const weekdays = ['日', '一', '二', '三', '四', '五', '六']
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 星期${weekdays[d.getDay()]}`
}

export default function TeacherWorkbenchPage() {
  const { data, loading, error } = useApi<WorkbenchData>('/api/teacher/workbench?range=7d')
  const { data: followUpData, refetch: refetchFollowUp } = useApi<{
    tasks?: FollowUpTask[]
    counts?: { total?: number; pending?: number; high_pending?: number }
  }>('/api/follow-up-tasks?status=pending')
  const { data: meData } = useApi<{ user?: { display_name?: string; username?: string } }>('/api/auth/me')
  const [generatingTasks, setGeneratingTasks] = useState(false)
  const [generatingMessage, setGeneratingMessage] = useState('')

  const followUpTasks = (followUpData?.tasks || []).slice(0, 5)
  const followUpCounts = {
    total: followUpData?.counts?.total || 0,
    pending: followUpData?.counts?.pending || 0,
    high_pending: followUpData?.counts?.high_pending || 0,
  }
  const teacherName = meData?.user
    ? (meData.user.display_name || meData.user.username || '老师')
    : '老师'

  const handleGenerateTasks = async () => {
    setGeneratingTasks(true)
    setGeneratingMessage('')
    try {
      const result = await apiSend<{ message: string }>('/api/follow-up-tasks/generate', 'POST')
      setGeneratingMessage(result.message)
      refetchFollowUp()
    } catch (err) {
      setGeneratingMessage(errorMessage(err, '生成失败'))
    } finally {
      setGeneratingTasks(false)
    }
  }

  if (loading) {
    return (
      <div className="py-20 text-center text-n-400 inline-flex items-center justify-center gap-2 w-full">
        <Loader2 size={16} className="animate-spin" /> 加载工作台数据...
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-danger-soft border border-danger/20 rounded-lg p-4 text-danger text-sm">{error}</div>
    )
  }

  if (!data) return null

  return (
    <div className="space-y-6">
      {/* 顶部：日期 + 问候 + 主要操作 */}
      <div>
        <div className="text-[12px] text-n-500 mb-1.5 tabular">{todayLabel()}</div>
        <PageHeader
          title={<>{greeting()}，{teacherName} <span className="inline-block ml-0.5">👋</span></>}
          subtitle={(() => {
            const s = []
            if (data.overview.pendingHomeworkReviews) s.push(`${data.overview.pendingHomeworkReviews} 份作业等待批改`)
            if (data.overview.pendingReportReviews) s.push(`${data.overview.pendingReportReviews} 份家长周报等审核`)
            if (data.overview.attentionCount) s.push(`${data.overview.attentionCount} 位学生需要关注`)
            return s.length ? `今天有 ${s.join('，')}。` : '今天没有紧急事项，可以做做规划。'
          })()}
          actions={
            <>
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-n-200 text-[12.5px] text-n-700 hover:bg-n-100"
              >
                <Calendar size={13} /> 本周看板
              </Link>
              <Link
                href="/objective-homeworks"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-teacher text-white text-[12.5px] hover:opacity-90"
              >
                <Plus size={13} /> 新建作业
              </Link>
            </>
          }
        />
      </div>

      {/* item 3: 新教师上手引导（步骤未走完时显示，全部完成或手动收起后自动隐藏） */}
      <TeacherOnboarding />

      {/* item 5: 今日待办——可一键直达处理的任务中心，替代原先的被动数字卡片 */}
      <TodayTasks
        pendingHomeworkReviews={data.overview.pendingHomeworkReviews}
        pendingReportReviews={data.overview.pendingReportReviews}
        pendingFeedbackCount={data.overview.pendingFeedbackCount || 0}
        attentionCount={data.overview.attentionCount}
        highPendingFollowUp={followUpCounts.high_pending}
        submissionRate={data.overview.submissionRate}
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 左侧主区：待批改作业 + 待讨论作业 */}
        <div className="lg:col-span-2 space-y-4">
          {/* 待批改作业 */}
          <section className="card">
            <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <h2 className="text-[14px] font-semibold text-n-900">待批改作业</h2>
                <span className="text-[11.5px] text-n-500">AI 已完成初批，等待审核 · 共 {data.actionItems.unreviewedHomeworks.length} 份</span>
              </div>
              <Link href="/objective-homeworks" className="text-[12.5px] text-teacher-fg hover:underline">查看全部 →</Link>
            </header>
            {data.actionItems.unreviewedHomeworks.length === 0 ? (
              <div className="py-10 text-center text-n-400 text-[13px]">暂无待审核作业</div>
            ) : (
              <ul className="divide-y divide-n-150">
                {data.actionItems.unreviewedHomeworks.map(hw => (
                  <li key={hw.id} className="px-4 py-3 hover:bg-n-50 transition flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] text-n-900 truncate">{hw.title}</div>
                      <div className="text-[11.5px] text-n-500 mt-0.5">{hw.class_name} · {hw.submission_count} 份提交</div>
                    </div>
                    <Link
                      href={`/objective-homeworks/${hw.id}`}
                      className="shrink-0 inline-flex items-center gap-1 h-7 px-2.5 rounded border border-n-200 text-[12px] text-n-700 hover:border-teacher hover:text-teacher-fg"
                    >
                      审核 <ChevronRight size={12} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 需要讨论的作业 */}
          {data.homeworksToDiscuss.length > 0 ? (
            <section className="card">
              <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-n-900">需要讨论的作业</h2>
                <span className="text-[11.5px] text-n-500">错误率 ≥ 40% 的题目较多</span>
              </header>
              <ul className="divide-y divide-n-150">
                {data.homeworksToDiscuss.map(hw => {
                  const isWarn = hw.accuracy >= 60
                  return (
                    <li key={hw.id} className="px-4 py-3 hover:bg-n-50 flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] text-n-900 truncate">{hw.title}</div>
                        <div className="text-[11.5px] text-n-500 mt-0.5">
                          {hw.class_name} · <span className="font-mono tabular">{hw.submission_count}</span> 份 ·
                          <span className="text-danger ml-1"><span className="font-mono tabular">{hw.high_error_question_count}</span> 道题错误率 ≥ 40%</span>
                        </div>
                      </div>
                      <div className="shrink-0 w-28">
                        <div className="flex items-baseline justify-between gap-2 mb-1">
                          <span className="text-[10.5px] text-n-400">正确率</span>
                          <span className={`text-[13.5px] font-mono font-semibold tabular ${isWarn ? 'text-warning' : 'text-danger'}`}>{hw.accuracy}%</span>
                        </div>
                        <div className="h-1 bg-n-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${isWarn ? 'bg-warning' : 'bg-danger'}`} style={{ width: `${Math.max(0, Math.min(100, hw.accuracy))}%` }} />
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>
          ) : null}

          {/* 待处理家长周报 */}
          <section className="card">
            <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <h2 className="text-[14px] font-semibold text-n-900">家长报告草稿</h2>
                {/* Feature ③: 未回复留言数（=0 时不显示） */}
                {data.overview.pendingFeedbackCount && data.overview.pendingFeedbackCount > 0 ? (
                  <span className="inline-flex items-center gap-1 text-[11.5px] text-warning">
                    <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                    未回复留言 <span className="font-mono tabular font-semibold">{data.overview.pendingFeedbackCount}</span> 条
                  </span>
                ) : null}
              </div>
              <Link href="/parent-reports" className="text-[12.5px] text-teacher-fg hover:underline">批量处理 →</Link>
            </header>
            {data.pendingParentReports.length === 0 ? (
              <div className="py-10 text-center text-n-400 text-[13px]">暂无待处理周报</div>
            ) : (
              <ul className="divide-y divide-n-150">
                {data.pendingParentReports.slice(0, 5).map(rpt => (
                  <li key={rpt.id} className="px-4 py-3 hover:bg-n-50 flex items-center gap-3">
                    <Avatar name={rpt.student_name} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] text-n-900 truncate">{rpt.student_name}</span>
                        <StatusChip status={rpt.status === 'draft' ? '草稿' : '待复核'} />
                      </div>
                      <div className="text-[11.5px] text-n-500 mt-0.5">
                        {rpt.class_name || '未分配班级'} · {rpt.report_type === 'single' ? '单次作业' : '周期报告'}
                      </div>
                    </div>
                    <Link href={`/parent-reports/${rpt.id}`} className="shrink-0 text-[12px] text-teacher-fg hover:underline">编辑</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* 右侧：需要关注的学生 + 跟进任务 */}
        <div className="space-y-4">
          {/* 需要关注的学生 */}
          <section className="card">
            <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-n-900 inline-flex items-center gap-1.5">
                <AlertTriangle size={13} className="text-danger" /> 需关注的学生
              </h2>
              <Link href="/students" className="text-[12.5px] text-teacher-fg hover:underline">全部 →</Link>
            </header>
            {data.studentsAttention.length === 0 ? (
              <div className="py-10 text-center text-n-400 text-[13px]">暂无需要特别关注的学生</div>
            ) : (
              <ul className="divide-y divide-n-150">
                {data.studentsAttention.slice(0, 6).map((stu, idx) => (
                  <li key={idx} className="px-4 py-3 flex items-center gap-3 hover:bg-n-50">
                    <Avatar name={stu.student_name} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[13.5px] text-n-900 truncate">{stu.student_name}</span>
                        <span className="text-[11px] text-n-400">{stu.class_name}</span>
                      </div>
                      <div className="text-[11px] text-n-500 mt-0.5 truncate">
                        {stu.reasons.slice(0, 2).join(' · ')}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-[14px] font-mono font-semibold text-danger tabular">{stu.accuracy}%</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* 跟进任务 AI 块 */}
          <AIBlock
            title="课后跟进任务"
            subtitle={`待处理 ${followUpCounts.pending} · 高优 ${followUpCounts.high_pending}`}
            action={
              <button
                onClick={handleGenerateTasks}
                disabled={generatingTasks}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-ai text-white text-[11.5px] hover:opacity-90 disabled:opacity-50"
              >
                {generatingTasks ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                {generatingTasks ? '生成中' : '一键生成'}
              </button>
            }
          >
            {generatingMessage ? <div className="text-[11.5px] text-success mb-2">{generatingMessage}</div> : null}
            {followUpTasks.length === 0 ? (
              <div className="text-[12.5px] text-n-500">暂无待处理任务，点击"一键生成"由 AI 分析最近数据建议跟进项。</div>
            ) : (
              <ul className="space-y-2">
                {followUpTasks.map(t => (
                  <li key={t.id} className="flex items-start gap-2">
                    <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                      t.priority === 'high' ? 'bg-danger' :
                      t.priority === 'medium' ? 'bg-warning' : 'bg-n-300'
                    }`} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[12.5px] text-n-800 truncate">{t.title}</div>
                      <div className="text-[11px] text-n-500 mt-0.5">{t.student_name} · {t.class_name}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/follow-up-tasks" className="mt-3 inline-flex items-center gap-1 text-[12px] text-ai-fg hover:underline">
              查看全部 <ChevronRight size={11} />
            </Link>
          </AIBlock>
        </div>
      </div>

      {/* 班级薄弱知识点 */}
      {data.classWeakPoints.length > 0 ? (
        <section className="card">
          <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-n-900">班级薄弱知识点（近 7 天）</h2>
            <Link href="/class-teaching-reports" className="inline-flex items-center gap-1 text-[12.5px] text-ai-fg hover:underline">
              <Sparkles size={11} /> 生成教学建议
            </Link>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-n-50">
                <tr className="text-n-500 text-[11.5px]">
                  <th className="px-4 py-2.5 text-left font-medium">班级</th>
                  <th className="px-4 py-2.5 text-left font-medium">薄弱知识点</th>
                  <th className="px-4 py-2.5 text-right font-medium">错误次数</th>
                  <th className="px-4 py-2.5 text-right font-medium">涉及学生</th>
                  <th className="px-4 py-2.5 text-right font-medium w-24"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-n-150">
                {(() => {
                  const maxErr = Math.max(1, ...data.classWeakPoints.map(w => w.error_count))
                  return data.classWeakPoints.map((wp, idx) => (
                    <tr key={idx} className="hover:bg-n-50">
                      <td className="px-4 py-2.5 text-n-800">{wp.class_name}</td>
                      <td className="px-4 py-2.5">
                        <span className="chip bg-info-soft text-info">{wp.knowledge_point}</span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-2">
                          <div className="flex-1 max-w-24 h-1 bg-n-100 rounded-full overflow-hidden">
                            <div className="h-full bg-danger rounded-full" style={{ width: `${(wp.error_count / maxErr) * 100}%` }} />
                          </div>
                          <span className="font-mono tabular text-danger font-semibold w-8 text-right">{wp.error_count}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular text-n-700">{wp.student_count} 人</td>
                      <td className="px-4 py-2.5 text-right">
                        <Link href={`/classes/${wp.class_id}`} className="text-[12px] text-teacher-fg hover:underline">查看班级</Link>
                      </td>
                    </tr>
                  ))
                })()}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* 快捷操作 */}
      <section>
        <h2 className="text-[14px] font-semibold text-n-900 mb-3">快捷操作</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {[
            { href: '/objective-homeworks', icon: ListTodo, label: '客观题作业' },
            { href: '/questions', icon: BookOpen, label: '题库管理' },
            { href: '/dashboard', icon: BarChart3, label: '数据看板' },
            { href: '/parent-reports', icon: FileText, label: '生成周报' },
            { href: '/students', icon: Users, label: '学生列表' },
            { href: '/follow-up-tasks', icon: Bell, label: '跟进任务' },
          ].map(it => (
            <Link
              key={it.href}
              href={it.href}
              className="card p-3 flex items-center gap-2 hover:border-teacher hover:bg-teacher-soft/30 transition"
            >
              <div className="w-8 h-8 rounded bg-n-100 text-n-600 flex items-center justify-center shrink-0">
                <it.icon size={15} strokeWidth={1.75} />
              </div>
              <span className="text-[12.5px] text-n-800">{it.label}</span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  )
}
