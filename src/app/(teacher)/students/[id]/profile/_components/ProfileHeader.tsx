'use client'

/**
 * 画像页顶部区块：面包屑、Hero 卡（含时间范围切换）、4 个统计卡、正确率趋势图。
 * 纯展示组件，range 状态由 page.tsx 持有（驱动 fetch），通过 props 传入。
 */

import Link from 'next/link'
import { Target, BookOpenCheck, AlertTriangle } from 'lucide-react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts'
import { StatCard, StatusChip, Avatar, ChartCard, CHART_COLORS, CHART_TOOLTIP } from '@/components/ui'
import type { ProfileData } from './shared'
import { statusMap } from './shared'

interface ProfileHeaderProps {
  data: ProfileData
  range: '7d' | '30d' | 'all'
  setRange: (range: '7d' | '30d' | 'all') => void
}

export function ProfileHeader({ data, range, setRange }: ProfileHeaderProps) {
  const s = statusMap[data.learningStatus.status] ?? { variant: 'info' as const, desc: '' }

  return (
    <>
      {/* 面包屑 */}
      <nav className="flex items-center gap-1.5 text-[12.5px] text-n-500">
        <Link href="/students" className="hover:text-n-700">学生</Link>
        <span className="text-n-300">/</span>
        <span className="text-n-700">{data.student.class_name || '未分配'}</span>
        <span className="text-n-300">/</span>
        <span className="text-n-700">{data.student.name}</span>
        <span className="text-n-300">/</span>
        <span className="text-n-900 font-medium">画像</span>
      </nav>

      {/* Hero 卡 */}
      <section className="card p-6">
        <div className="flex items-start gap-5">
          <Avatar name={data.student.name} size={72} />
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-3 flex-wrap">
              <h1 className="text-[26px] font-semibold text-n-900 tracking-tight leading-tight">{data.student.name}</h1>
              <StatusChip status={data.learningStatus.label} variant={s.variant} />
            </div>
            <div className="mt-2 text-[13px] text-n-500 flex items-center gap-3 flex-wrap">
              <span>{data.student.class_name || '未分配班级'}</span>
              <span className="text-n-300">·</span>
              <span>学号 <span className="font-mono tabular text-n-700">{data.student.id}</span></span>
            </div>
            {s.desc ? <p className="mt-3 text-[12.5px] text-n-600 leading-relaxed max-w-2xl">{s.desc}</p> : null}
          </div>

          {/* 时间范围 */}
          <div className="bg-n-100 rounded-lg p-1 flex gap-0.5 shrink-0">
            {([
              { k: '7d', label: '7 天' },
              { k: '30d', label: '30 天' },
              { k: 'all', label: '全部' },
            ] as const).map(opt => (
              <button
                key={opt.k}
                onClick={() => setRange(opt.k)}
                className={`px-3 h-7 rounded-md text-[12px] font-medium transition ${
                  range === opt.k ? 'bg-white text-teacher-fg shadow-sm' : 'text-n-500 hover:text-n-700'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4 个统计 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="近期正确率" value={data.overview.avgAccuracy} unit="%" tone={data.overview.avgAccuracy >= 80 ? 'success' : data.overview.avgAccuracy >= 60 ? 'warning' : 'danger'} icon={Target} />
        <StatCard label="完成作业" value={data.overview.totalHomeworks} unit="次" sub={`答题 ${data.overview.totalQuestions} 题`} tone="accent" icon={BookOpenCheck} />
        <StatCard label="练习完成率" value={data.overview.practiceCompletion} unit="%" sub={`复习 ${data.overview.reviewCompletion}%`} tone={data.overview.practiceCompletion >= 80 ? 'success' : 'info'} />
        <StatCard label="错题数" value={data.overview.totalWrong} unit="题" tone="danger" icon={AlertTriangle} sub={`已巩固 ${data.masteryStatusStats.mastered}`} />
      </div>

      {/* 正确率趋势 */}
      <ChartCard
        title="正确率趋势"
        subtitle={`最近 ${data.accuracyTrend.length} 个数据点`}
        height={200}
        empty={data.accuracyTrend.length === 0}
        emptyText="暂无数据"
      >
        <AreaChart data={data.accuracyTrend} margin={{ top: 10, right: 20, bottom: 0, left: -10 }}>
          <defs>
            <linearGradient id="accuracyGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART_COLORS.primary} stopOpacity={0.28} />
              <stop offset="100%" stopColor={CHART_COLORS.primary} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.grid} vertical={false} />
          <XAxis dataKey="date" stroke={CHART_COLORS.axis} fontSize={11} tickLine={false} axisLine={false} />
          <YAxis stroke={CHART_COLORS.axis} fontSize={11} tickLine={false} axisLine={false} domain={[0, 100]} ticks={[25, 50, 75, 100]} />
          <Tooltip {...CHART_TOOLTIP} formatter={(v) => [`${v}%`, '正确率']} />
          <Area type="monotone" dataKey="rate" stroke={CHART_COLORS.primary} strokeWidth={2}
            fill="url(#accuracyGradient)"
            dot={{ r: 3, fill: CHART_COLORS.primary, strokeWidth: 0 }}
            activeDot={{ r: 5 }}
          />
        </AreaChart>
      </ChartCard>
    </>
  )
}
