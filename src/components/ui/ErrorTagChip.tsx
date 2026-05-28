// 错因标签 — 8 个固定值，灰底
const TAGS = new Set([
  '概念不清', '方法不会', '审题失误', '计算错误',
  '记忆不牢', '迁移失败', '粗心习惯', '表达不规范',
])

interface ErrorTagChipProps {
  children: string
  className?: string
}

export default function ErrorTagChip({ children, className = '' }: ErrorTagChipProps) {
  if (!children || children === '无') return null
  const isKnown = TAGS.has(children)
  return (
    <span className={`chip ${isKnown ? 'bg-n-100 text-n-700' : 'bg-n-50 text-n-600'} ${className}`}>
      {children}
    </span>
  )
}
