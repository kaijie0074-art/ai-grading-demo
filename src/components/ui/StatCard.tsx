import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react'

type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger' | 'info'

interface StatCardProps {
  label: string
  value: string | number
  unit?: string
  sub?: string
  tone?: Tone
  icon?: LucideIcon
  trend?: { up: boolean; text: string } | null
}

const toneClasses: Record<Tone, { iconBg: string; iconColor: string }> = {
  neutral: { iconBg: 'bg-n-100', iconColor: 'text-n-600' },
  accent: { iconBg: 'bg-teacher-soft', iconColor: 'text-teacher-fg' },
  success: { iconBg: 'bg-success-soft', iconColor: 'text-success' },
  warning: { iconBg: 'bg-warning-soft', iconColor: 'text-warning' },
  danger: { iconBg: 'bg-danger-soft', iconColor: 'text-danger' },
  info: { iconBg: 'bg-info-soft', iconColor: 'text-info' },
}

export default function StatCard({
  label,
  value,
  unit,
  sub,
  tone = 'neutral',
  icon: Icon,
  trend,
}: StatCardProps) {
  const t = toneClasses[tone]
  return (
    <div className="card p-4 flex-1 min-w-0">
      <div className="flex items-start justify-between mb-3">
        <div className="text-[12px] text-n-500 leading-tight">{label}</div>
        {Icon ? (
          <div className={`w-7 h-7 rounded-md ${t.iconBg} ${t.iconColor} flex items-center justify-center shrink-0`}>
            <Icon size={14} strokeWidth={2} />
          </div>
        ) : null}
      </div>
      <div className="flex items-baseline gap-1 mb-1">
        <span className="font-mono font-semibold text-2xl text-n-900 tabular">{value}</span>
        {unit ? <span className="text-[12px] text-n-500">{unit}</span> : null}
      </div>
      {sub ? <div className="text-[11.5px] text-n-500">{sub}</div> : null}
      {trend ? (
        <div className={`mt-2 inline-flex items-center gap-1 text-[11.5px] font-medium ${trend.up ? 'text-success' : 'text-danger'}`}>
          {trend.up ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
          <span className="font-mono tabular">{trend.text}</span>
        </div>
      ) : null}
    </div>
  )
}
