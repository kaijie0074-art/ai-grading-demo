import { Sparkles } from 'lucide-react'
import { ReactNode } from 'react'

interface AIBlockProps {
  title: string
  subtitle?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}

export default function AIBlock({ title, subtitle, action, children, className = '' }: AIBlockProps) {
  return (
    <div className={`bg-gradient-to-b from-ai-soft to-white border border-ai-soft rounded-lg p-4 ${className}`}>
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-start gap-2 min-w-0">
          <div className="w-6 h-6 rounded bg-ai/10 text-ai flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles size={13} strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <div className="text-[13.5px] font-semibold text-ai-fg leading-tight">{title}</div>
            {subtitle ? <div className="text-[11.5px] text-ai-fg/70 mt-0.5">{subtitle}</div> : null}
          </div>
        </div>
        {action}
      </div>
      <div className="text-[13px] text-n-800 leading-relaxed">{children}</div>
    </div>
  )
}

interface AISectionProps {
  label: string
  children: ReactNode
}

export function AISection({ label, children }: AISectionProps) {
  return (
    <div className="mb-3 last:mb-0">
      <div className="text-[11.5px] font-medium text-ai-fg/80 mb-1.5">{label}</div>
      <div className="text-[13px] text-n-800 leading-relaxed">{children}</div>
    </div>
  )
}
