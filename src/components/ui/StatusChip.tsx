// 通用状态徽章 — 按文本自动映射颜色
// 业务状态分类来自 04-COMPONENT-PATTERNS.md：
//   - 已掌握 / 已发送 / 已确认 / 已完成 → success
//   - 巩固中 / 进行中 / 待复核 → info
//   - 需练习 / 待发送 → warning
//   - 薄弱 / 已截止 / 已逾期 → danger
//   - 草稿 / AI 草稿 → ai 紫

type Variant = 'success' | 'info' | 'warning' | 'danger' | 'ai' | 'neutral'

const MAP: Record<string, Variant> = {
  '已掌握': 'success',
  '已发送': 'success',
  '已确认': 'success',
  '已完成': 'success',
  '正常': 'success',
  '进步': 'success',
  '巩固中': 'info',
  '进行中': 'info',
  '待复核': 'info',
  '已发布': 'info',
  '需练习': 'warning',
  '待发送': 'warning',
  '需关注': 'warning',
  '薄弱': 'danger',
  '已截止': 'danger',
  '已逾期': 'danger',
  '已退步': 'danger',
  '关闭': 'danger',
  '草稿': 'ai',
  'AI 草稿': 'ai',
  'AI草稿': 'ai',
}

const STYLES: Record<Variant, string> = {
  success: 'bg-success-soft text-success',
  info: 'bg-info-soft text-info',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
  ai: 'bg-ai-soft text-ai-fg',
  neutral: 'bg-n-100 text-n-700',
}

interface StatusChipProps {
  status: string
  variant?: Variant
  className?: string
}

export default function StatusChip({ status, variant, className = '' }: StatusChipProps) {
  const v = variant ?? MAP[status] ?? 'neutral'
  return (
    <span className={`chip ${STYLES[v]} ${className}`}>{status}</span>
  )
}
