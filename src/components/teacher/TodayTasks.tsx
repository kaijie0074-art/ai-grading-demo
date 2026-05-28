'use client'

// item 5: 工作台「今日待办」任务中心
// 把原来 4 张被动的数字卡片，换成一条条可一键直达处理的待办。
// 全部清零时给正反馈。

import Link from 'next/link'
import {
  Inbox, FileText, MessageCircle, Bell, AlertTriangle, ArrowRight, CheckCircle2, Target,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

interface TodayTasksProps {
  pendingHomeworkReviews: number
  pendingReportReviews: number
  pendingFeedbackCount: number
  attentionCount: number
  highPendingFollowUp: number
  submissionRate: number
}

type Priority = 'high' | 'medium'

interface TaskRow {
  icon: LucideIcon
  priority: Priority
  text: React.ReactNode
  href: string
  cta: string
}

const DOT: Record<Priority, string> = {
  high: 'bg-danger',
  medium: 'bg-warning',
}

export default function TodayTasks({
  pendingHomeworkReviews,
  pendingReportReviews,
  pendingFeedbackCount,
  attentionCount,
  highPendingFollowUp,
  submissionRate,
}: TodayTasksProps) {
  const rows: TaskRow[] = []
  const num = (n: number) => <span className="font-mono tabular font-semibold">{n}</span>

  if (pendingHomeworkReviews > 0) {
    rows.push({
      icon: Inbox,
      priority: 'high',
      text: <>{num(pendingHomeworkReviews)} 份作业等待批改审核</>,
      href: '/objective-homeworks',
      cta: '去批改',
    })
  }
  if (pendingFeedbackCount > 0) {
    rows.push({
      icon: MessageCircle,
      priority: 'high',
      text: <>{num(pendingFeedbackCount)} 条家长留言还没回复</>,
      href: '/parent-reports',
      cta: '去回复',
    })
  }
  if (pendingReportReviews > 0) {
    rows.push({
      icon: FileText,
      priority: 'medium',
      text: <>{num(pendingReportReviews)} 份家长周报待审核发送</>,
      href: '/parent-reports',
      cta: '去审核',
    })
  }
  if (highPendingFollowUp > 0) {
    rows.push({
      icon: Bell,
      priority: 'high',
      text: <>{num(highPendingFollowUp)} 个高优先级课后跟进待处理</>,
      href: '/follow-up-tasks',
      cta: '去处理',
    })
  }
  if (attentionCount > 0) {
    rows.push({
      icon: AlertTriangle,
      priority: 'medium',
      text: <>{num(attentionCount)} 位学生近期表现需要关注</>,
      href: '/students',
      cta: '去查看',
    })
  }

  // 高优先级排前面
  rows.sort((a, b) => (a.priority === b.priority ? 0 : a.priority === 'high' ? -1 : 1))

  const rateTone =
    submissionRate >= 80 ? 'text-success' : submissionRate >= 60 ? 'text-warning' : 'text-danger'

  return (
    <section className="card overflow-hidden">
      <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-n-900">今日待办</h2>
        <span className="text-[11.5px] text-n-500">
          {rows.length > 0 ? (
            <>共 <span className="font-mono tabular font-semibold text-n-700">{rows.length}</span> 类事项</>
          ) : (
            '全部处理完毕'
          )}
        </span>
      </header>

      {rows.length === 0 ? (
        <div className="py-10 flex flex-col items-center justify-center text-center">
          <CheckCircle2 size={28} className="text-success mb-2" strokeWidth={1.75} />
          <div className="text-[13.5px] text-n-700 font-medium">今天没有待办事项</div>
          <div className="text-[12px] text-n-500 mt-1">趁手头空，做做下周的教学规划吧。</div>
        </div>
      ) : (
        <ul className="divide-y divide-n-150">
          {rows.map((r, i) => (
            <li key={i} className="px-4 py-3 flex items-center gap-3 hover:bg-n-50 transition">
              <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${DOT[r.priority]}`} />
              <span className="w-8 h-8 rounded bg-n-100 text-n-600 flex items-center justify-center shrink-0">
                <r.icon size={15} strokeWidth={1.75} />
              </span>
              <span className="min-w-0 flex-1 text-[13.5px] text-n-800">{r.text}</span>
              <Link
                href={r.href}
                className="shrink-0 inline-flex items-center gap-1 h-7 px-2.5 rounded bg-teacher text-white text-[12px] hover:opacity-90"
              >
                {r.cta} <ArrowRight size={12} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <footer className="px-4 h-10 border-t border-n-150 flex items-center gap-1.5 text-[12px] text-n-500">
        <Target size={13} className={rateTone} />
        近 7 日作业提交率 <span className={`font-mono tabular font-semibold ${rateTone}`}>{submissionRate}%</span>
      </footer>
    </section>
  )
}
