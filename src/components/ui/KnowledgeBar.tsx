// 知识点进度条：按 level 自动着色
type Status = '已掌握' | '巩固中' | '需练习' | '薄弱'
export type KnowledgeBarSize = 'compact' | 'default' | 'large'

function levelStatus(level: number): Status {
  if (level >= 80) return '已掌握'
  if (level >= 60) return '巩固中'
  if (level >= 50) return '需练习'
  return '薄弱'
}

const COLOR: Record<Status, { bar: string; text: string; soft: string }> = {
  '已掌握': { bar: 'bg-success', text: 'text-success', soft: 'bg-success-soft' },
  '巩固中': { bar: 'bg-info', text: 'text-info', soft: 'bg-info-soft' },
  '需练习': { bar: 'bg-warning', text: 'text-warning', soft: 'bg-warning-soft' },
  '薄弱': { bar: 'bg-danger', text: 'text-danger', soft: 'bg-danger-soft' },
}

const SIZE: Record<KnowledgeBarSize, {
  name: string; status: string; pct: string; attempts: string; gap: string; track: string; pctWidth: string
}> = {
  compact: {
    name: 'text-[12px]',
    status: 'text-[10.5px]',
    pct: 'text-[11px]',
    attempts: 'text-[10.5px]',
    gap: 'mb-1 gap-1.5',
    track: 'h-1',
    pctWidth: 'w-7',
  },
  default: {
    name: 'text-[13px]',
    status: 'text-[11.5px]',
    pct: 'text-[12px]',
    attempts: 'text-[11px]',
    gap: 'mb-1.5 gap-2',
    track: 'h-1.5',
    pctWidth: 'w-9',
  },
  large: {
    name: 'text-[14px] font-medium',
    status: 'text-[12.5px]',
    pct: 'text-[14px]',
    attempts: 'text-[12px]',
    gap: 'mb-2 gap-2.5',
    track: 'h-2.5',
    pctWidth: 'w-11',
  },
}

interface KnowledgeBarProps {
  name: string
  level: number  // 0-100
  attempts?: number
  status?: Status
  size?: KnowledgeBarSize
  showStatus?: boolean
}

export default function KnowledgeBar({ name, level, attempts, status, size = 'default', showStatus = true }: KnowledgeBarProps) {
  const s = status ?? levelStatus(level)
  const c = COLOR[s]
  const sz = SIZE[size]
  const pct = Math.max(0, Math.min(100, level))
  return (
    <div>
      <div className={`flex items-center justify-between ${sz.gap}`}>
        <span className={`${sz.name} text-n-800 truncate`}>{name}</span>
        <div className="flex items-center gap-2 shrink-0">
          {attempts !== undefined ? (
            <span className={`${sz.attempts} text-n-500 font-mono tabular`}>{attempts} 次</span>
          ) : null}
          {showStatus ? (
            <span className={`${sz.status} font-medium ${c.text}`}>{s}</span>
          ) : null}
          <span className={`${sz.pct} font-mono tabular text-n-700 ${sz.pctWidth} text-right`}>{pct}</span>
        </div>
      </div>
      <div className={`${sz.track} bg-n-100 rounded-full overflow-hidden`}>
        <div className={`h-full ${c.bar} rounded-full`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
