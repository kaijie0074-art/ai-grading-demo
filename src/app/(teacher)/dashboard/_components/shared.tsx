'use client'

/**
 * dashboard 各视图共用的基座：导航类型、正确率配色、页壳、加载态、入口卡。
 * 原 dashboard/page.tsx 单文件 1465 行，按视图拆分后此文件收敛公共部分。
 */

import { ChevronLeft, ChevronRight, Users, Loader2 } from 'lucide-react'
import { PageHeader } from '@/components/ui'

/** dashboard 内部导航：把参数对象拼成 query string 后 router.push。 */
export type NavFn = (params: Record<string, string>) => void

export const rateTone = (rate: number): 'success' | 'warning' | 'danger' =>
  rate >= 80 ? 'success' : rate >= 60 ? 'warning' : 'danger'

export const rateClass = (rate: number) =>
  rate >= 80 ? 'text-success' : rate >= 60 ? 'text-warning' : 'text-danger'

export function Shell({ title, subtitle, back, actions, children }: { title: string; subtitle?: string; back?: () => void; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        {back ? (
          <button onClick={back} className="w-8 h-8 rounded hover:bg-n-100 inline-flex items-center justify-center text-n-500">
            <ChevronLeft size={16} />
          </button>
        ) : null}
        <PageHeader title={title} subtitle={subtitle} actions={actions} className="!mb-0 flex-1" />
      </div>
      {children}
    </div>
  )
}

export function Loading() {
  return (
    <div className="py-20 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full">
      <Loader2 size={15} className="animate-spin" /> 加载中...
    </div>
  )
}

/** 数据加载失败时的小行提示，替代永久空白面板。 */
export function ErrorLine({ message }: { message?: string }) {
  return (
    <div className="py-10 text-center text-danger text-[13px]">
      {message || '加载失败，请稍后重试'}
    </div>
  )
}

export function EntryCard({ icon: Icon, title, description, onClick }: { icon: typeof Users; title: string; description: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="card p-5 text-left hover:border-teacher hover:bg-teacher-soft/30 transition group"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-lg bg-teacher-soft text-teacher-fg flex items-center justify-center shrink-0">
          <Icon size={18} strokeWidth={1.75} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-[14.5px] font-semibold text-n-900">{title}</div>
          <p className="text-[12.5px] text-n-500 mt-1">{description}</p>
        </div>
        <ChevronRight size={16} className="text-n-300 group-hover:text-teacher transition shrink-0 mt-1" />
      </div>
    </button>
  )
}
