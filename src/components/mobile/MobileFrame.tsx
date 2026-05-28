'use client'

import { ReactNode, useEffect, useState } from 'react'

interface MobileFrameProps {
  children: ReactNode
  theme?: 'student' | 'parent'
  hideStatusBar?: boolean
  className?: string
}

// 状态栏 — 模拟 iOS 顶部（时间实时刷新）
function StatusBar() {
  // 初始空字符串避免 SSR/CSR hydration 时区不一致报错；mount 后再用本地时间
  const [now, setNow] = useState('')
  useEffect(() => {
    const tick = () => {
      const d = new Date()
      const h = String(d.getHours()).padStart(2, '0')
      const m = String(d.getMinutes()).padStart(2, '0')
      setNow(`${h}:${m}`)
    }
    tick()
    const id = setInterval(tick, 30000) // 每 30s 刷一次，足够精确
    return () => clearInterval(id)
  }, [])
  return (
    <div className="h-9 flex items-center justify-between px-6 text-[14px] font-medium tabular text-n-900 select-none">
      <span className="font-mono">{now || ' '}</span>
      <div className="flex items-center gap-1 text-n-700">
        <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-hidden>
          <rect x="0" y="7" width="3" height="4" rx="0.5" fill="currentColor" />
          <rect x="4" y="5" width="3" height="6" rx="0.5" fill="currentColor" />
          <rect x="8" y="3" width="3" height="8" rx="0.5" fill="currentColor" />
          <rect x="12" y="0" width="3" height="11" rx="0.5" fill="currentColor" opacity="0.4" />
        </svg>
        <svg width="14" height="10" viewBox="0 0 14 10" fill="none" aria-hidden>
          <path d="M7 2c1.8 0 3.5.6 4.8 1.7l1-1.1A8.9 8.9 0 007 0a8.9 8.9 0 00-5.8 2.6l1 1.1A7 7 0 017 2zM7 5c.9 0 1.8.3 2.4.9l1-1.1A5.5 5.5 0 007 3.5a5.5 5.5 0 00-3.4 1.3l1 1.1A3.5 3.5 0 017 5zm0 3a1.5 1.5 0 100 3 1.5 1.5 0 000-3z" fill="currentColor" />
        </svg>
        <svg width="22" height="11" viewBox="0 0 22 11" fill="none" aria-hidden>
          <rect x="0.5" y="0.5" width="18" height="10" rx="2" stroke="currentColor" />
          <rect x="2" y="2" width="15" height="7" rx="1" fill="currentColor" />
          <rect x="19.5" y="3.5" width="1.5" height="4" rx="0.5" fill="currentColor" />
        </svg>
      </div>
    </div>
  )
}

export default function MobileFrame({ children, hideStatusBar, className = '' }: MobileFrameProps) {
  return (
    <div className={`max-w-md mx-auto min-h-screen flex flex-col ${className}`}>
      {!hideStatusBar ? <StatusBar /> : null}
      <div className="flex-1 min-h-0">{children}</div>
    </div>
  )
}
