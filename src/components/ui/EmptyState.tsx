import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'

interface EmptyStateAction {
  label: string
  href?: string
  onClick?: () => void
}

interface EmptyStateProps {
  icon?: LucideIcon
  title: string
  description?: string
  action?: EmptyStateAction
  className?: string
}

/**
 * 通用空状态：图标 + 标题 + 说明 + 可选 CTA。
 * 用于列表页 / 面板在「还没有数据」时给出明确的下一步，而不是一行灰字。
 */
export default function EmptyState({ icon: Icon, title, description, action, className = '' }: EmptyStateProps) {
  const btnCls =
    'mt-4 inline-flex items-center gap-1.5 h-8 px-3.5 rounded bg-teacher text-white text-[12.5px] hover:opacity-90'
  return (
    <div className={`flex flex-col items-center justify-center text-center py-12 px-4 ${className}`}>
      {Icon && (
        <div className="w-12 h-12 rounded-full bg-n-100 text-n-400 flex items-center justify-center mb-3">
          <Icon size={22} strokeWidth={1.75} />
        </div>
      )}
      <div className="text-[14px] font-medium text-n-700">{title}</div>
      {description && <div className="text-[12.5px] text-n-500 mt-1 max-w-sm leading-relaxed">{description}</div>}
      {action &&
        (action.href ? (
          <Link href={action.href} className={btnCls}>
            {action.label}
          </Link>
        ) : (
          <button type="button" onClick={action.onClick} className={btnCls}>
            {action.label}
          </button>
        ))}
    </div>
  )
}
