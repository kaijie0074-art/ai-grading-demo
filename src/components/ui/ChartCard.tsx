'use client'

import { ReactNode } from 'react'
import { ResponsiveContainer } from 'recharts'

interface ChartCardProps {
  title: string
  subtitle?: string
  action?: ReactNode
  height?: number
  className?: string
  empty?: boolean
  emptyText?: string
  children: ReactNode
}

// 通用图表卡：统一标题/副标/操作位/高度/空态
// children 应为 recharts 的根组件（LineChart / BarChart / RadarChart / PieChart），
// 会被 ResponsiveContainer 包裹自适应宽度。
export default function ChartCard({
  title,
  subtitle,
  action,
  height = 240,
  className = '',
  empty = false,
  emptyText = '暂无数据',
  children,
}: ChartCardProps) {
  return (
    <section className={`card p-4 ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h3 className="text-[14px] font-semibold text-n-900 leading-tight">{title}</h3>
          {subtitle ? <p className="text-[11.5px] text-n-500 mt-0.5">{subtitle}</p> : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {empty ? (
        <div className="flex items-center justify-center text-[12px] text-n-400" style={{ height }}>
          {emptyText}
        </div>
      ) : (
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            {children as React.ReactElement}
          </ResponsiveContainer>
        </div>
      )}
    </section>
  )
}

// 统一的图表配色，供 chart 内的 Line / Bar / Radar 等使用
export const CHART_COLORS = {
  primary: 'oklch(0.42 0.16 264)',   // teacher accent
  student: 'oklch(0.55 0.19 248)',   // student accent
  parent: 'oklch(0.42 0.08 165)',    // parent accent
  ai: 'oklch(0.55 0.18 290)',        // ai purple
  success: 'oklch(0.58 0.14 155)',
  warning: 'oklch(0.72 0.15 70)',
  danger: 'oklch(0.58 0.18 27)',
  info: 'oklch(0.58 0.14 235)',
  grid: 'oklch(0.92 0.005 240)',     // n-200
  axis: 'oklch(0.58 0.01 240)',      // n-500
}

// 通用 tooltip 样式（recharts contentStyle 直接复用）
export const CHART_TOOLTIP = {
  contentStyle: {
    fontSize: 11.5,
    borderRadius: 6,
    border: `1px solid ${CHART_COLORS.grid}`,
    boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
    padding: '6px 10px',
  },
  labelStyle: { color: CHART_COLORS.axis, fontSize: 11, marginBottom: 2 },
  itemStyle: { padding: 0 },
}
