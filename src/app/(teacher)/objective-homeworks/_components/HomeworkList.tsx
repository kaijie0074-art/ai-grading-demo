'use client'

/**
 * 客观题作业列表：顶部 4 卡 KPI + 作业表格。
 * 纯展示组件，作业数据与回调由 page.tsx 经 props 注入。
 */

import Link from 'next/link'
import { StatCard, EmptyState } from '@/components/ui'
import { ClipboardList, PlayCircle, CheckCircle2, FileEdit } from 'lucide-react'
import type { ObjectiveHomework } from './shared'

interface HomeworkListProps {
  homeworks: ObjectiveHomework[]
  loading: boolean
  copiedId: number | null
  onCopyLink: (id: number) => void
  onDuplicate: (id: number) => void
  onDelete: (id: number) => void
  onCreate: () => void
}

export function HomeworkList({
  homeworks,
  loading,
  copiedId,
  onCopyLink,
  onDuplicate,
  onDelete,
  onCreate,
}: HomeworkListProps) {
  // P3-A: 顶部 4 卡 KPI（全部 / 进行中 / 已截止 / 草稿）
  const now = new Date()
  const kpiTotal = homeworks.length
  const kpiActive = homeworks.filter(h => h.status === 'published').length
  const kpiClosed = homeworks.filter(h =>
    h.status === 'closed' || (!!h.deadline && new Date(h.deadline) < now)
  ).length
  const kpiDraft = homeworks.filter(h => h.status === 'draft').length

  return (
    <>
      {/* P3-A: 4 卡 KPI 行 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard label="全部" value={kpiTotal} tone="neutral" icon={ClipboardList} />
        <StatCard label="进行中" value={kpiActive} tone="success" icon={PlayCircle} />
        <StatCard label="已截止" value={kpiClosed} tone="warning" icon={CheckCircle2} />
        <StatCard label="草稿" value={kpiDraft} tone="info" icon={FileEdit} />
      </div>

      {loading ? (
        <div className="py-8 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
      ) : homeworks.length === 0 ? (
        <div className="bg-white rounded-lg border border-n-200">
          <EmptyState
            icon={ClipboardList}
            title="还没有客观题作业"
            description="从题库选题生成作业，学生用链接作答，系统自动批改并统计。"
            action={{ label: '+ 创建作业', onClick: onCreate }}
          />
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-n-200 overflow-hidden">
          <table className="w-full">
            <thead className="bg-n-50">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-medium text-n-700">标题</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-n-700">班级</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-n-700">学科</th>
                <th className="px-4 py-3 text-right text-sm font-medium text-n-700">题数</th>
                <th className="px-4 py-3 text-right text-sm font-medium text-n-700">提交人数</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-n-700">创建时间</th>
                <th className="px-4 py-3 text-center text-sm font-medium text-n-700">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-200">
              {homeworks.map(hw => (
                <tr key={hw.id} className="hover:bg-n-50">
                  <td className="px-4 py-3">
                    <Link href={`/objective-homeworks/${hw.id}`} className="text-teacher-fg hover:underline font-medium">
                      {hw.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-sm text-n-600">{hw.class_name || '-'}</td>
                  <td className="px-4 py-3 text-sm text-n-600">{hw.subject || '-'}</td>
                  <td className="px-4 py-3 text-sm text-right font-mono tabular">{hw.question_count}</td>
                  <td className="px-4 py-3 text-sm text-right font-mono tabular">{hw.submission_count}</td>
                  <td className="px-4 py-3 text-sm text-n-500 font-mono tabular">{hw.created_at?.slice(0, 16)}</td>
                  <td className="px-4 py-3 text-center space-x-2">
                    <button
                      onClick={() => onCopyLink(hw.id)}
                      className="text-sm text-success hover:underline"
                    >
                      {copiedId === hw.id ? '已复制' : '复制链接'}
                    </button>
                    <button
                      onClick={() => onDuplicate(hw.id)}
                      className="text-sm text-teacher-fg hover:underline"
                    >
                      复制
                    </button>
                    <button
                      onClick={() => onDelete(hw.id)}
                      className="text-sm text-danger hover:underline"
                    >
                      删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
