'use client'

/**
 * 作业头部卡（标题 / 元信息 / 操作按钮）与 5 张 KPI 统计卡。
 * 纯展示型：所有数据与回调经 props 传入，不持有共享 state。
 */

import { Users, Trophy, Award, AlertTriangle, Target, Sparkles, Link2 } from 'lucide-react'
import { StatCard, StatusChip, useConfirm } from '@/components/ui'
import type { HomeworkDetail, Summary } from './shared'

export function HomeworkHeader({
  hw,
  hwId,
  copied,
  onCopyLink,
  onGoReports,
  onUpdateStatus,
}: {
  hw: HomeworkDetail
  hwId: string
  copied: boolean
  onCopyLink: () => void
  onGoReports: () => void
  onUpdateStatus: (body: Record<string, unknown>) => void | Promise<void>
}) {
  const confirm = useConfirm()
  const statusChip: '已发布' | '草稿' | '已截止' =
    hw.status === 'published' ? '已发布' :
    hw.status === 'draft' ? '草稿' :
    '已截止'
  const deadlinePast = hw.deadline ? new Date(hw.deadline) < new Date() : false

  return (
    <section className="card p-6">
      <div className="flex items-start gap-5 flex-wrap">
        <div className="w-14 h-14 rounded-xl bg-teacher-soft text-teacher-fg flex items-center justify-center shrink-0">
          <Trophy size={22} strokeWidth={1.75} />
        </div>
        <div className="flex-1 min-w-[260px]">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-[22px] font-semibold text-n-900 leading-tight">{hw.title}</h1>
            <StatusChip status={statusChip} />
          </div>
          <div className="mt-2 text-[12.5px] text-n-500 flex items-center gap-2 flex-wrap font-mono tabular">
            <span>{hw.class_name || '未分配班级'}</span>
            <span className="text-n-300">·</span>
            <span>{hw.subject || '未设置学科'}</span>
            <span className="text-n-300">·</span>
            <span>{hw.questions.length} 题</span>
            <span className="text-n-300">·</span>
            <span>创建于 {hw.created_at?.slice(0, 10)}</span>
            {hw.deadline ? (
              <>
                <span className="text-n-300">·</span>
                <span className={deadlinePast ? 'text-danger' : 'text-warning'}>
                  截止 {hw.deadline.slice(0, 16)}{deadlinePast ? ' (已截止)' : ''}
                </span>
              </>
            ) : null}
          </div>
          {hw.description ? (
            <p className="mt-3 text-[12.5px] text-n-600 leading-relaxed max-w-2xl">{hw.description}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-2 shrink-0 items-end">
          <div className="flex gap-2">
            <button
              onClick={onGoReports}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded bg-ai text-white text-[12.5px] hover:opacity-90"
            >
              <Sparkles size={13} /> 批量生成周报
            </button>
            <button
              onClick={onCopyLink}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-n-200 text-[12.5px] text-n-700 hover:border-success hover:text-success"
            >
              <Link2 size={13} /> {copied ? '已复制' : '复制提交链接'}
            </button>
          </div>
          <div className="flex gap-2">
            {hw.status === 'draft' ? (
              <button onClick={() => onUpdateStatus({ status: 'published', published_at: new Date().toISOString() })} className="h-7 px-2.5 rounded bg-teacher text-white text-[11.5px] hover:opacity-90">发布作业</button>
            ) : null}
            {hw.status === 'published' ? (
              <button onClick={async () => {
                if (!(await confirm({ message: '确定要关闭此作业吗？关闭后学生将无法提交。', danger: true }))) return
                onUpdateStatus({ status: 'closed' })
              }} className="h-7 px-2.5 rounded border border-danger/40 text-danger text-[11.5px] hover:bg-danger-soft">关闭作业</button>
            ) : null}
            {hw.status === 'closed' ? (
              <button onClick={() => onUpdateStatus({ status: 'published' })} className="h-7 px-2.5 rounded bg-success text-white text-[11.5px] hover:opacity-90">重新开放</button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

export function HomeworkKpiCards({ summary }: { summary: Summary }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
      <StatCard label="已提交" value={summary.submitted_count} unit="人" tone="accent" icon={Users} />
      <StatCard label="平均分" value={summary.avg_score} tone="info" icon={Award} />
      <StatCard label="最高分" value={summary.max_score} tone="success" icon={Trophy} />
      <StatCard label="最低分" value={summary.min_score} tone="warning" icon={AlertTriangle} />
      <StatCard label="平均正确率" value={summary.avg_accuracy} unit="%" tone={summary.avg_accuracy >= 80 ? 'success' : summary.avg_accuracy >= 60 ? 'warning' : 'danger'} icon={Target} />
    </div>
  )
}
