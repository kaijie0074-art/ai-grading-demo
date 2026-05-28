import { ReactNode } from 'react'

// 信件式排版 — 家长报告、老师寄语用
// 宋体 + 大行距 + 左侧 3px accent 色条

interface LetterProps {
  author?: { name: string; role?: string }
  children: ReactNode
  className?: string
}

export default function Letter({ author, children, className = '' }: LetterProps) {
  return (
    <div className={`pl-4 border-l-[3px] border-parent ${className}`}>
      <div className="font-serif text-[14.5px] text-n-800 leading-[1.85] tracking-[0.01em]">{children}</div>
      {author ? (
        <div className="mt-3 text-right text-[12px] text-n-500 font-serif">
          —— {author.name}
          {author.role ? <span className="ml-1 text-n-400">· {author.role}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
