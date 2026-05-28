/**
 * Demo 版顶部 banner —— 作品集演示标识 + 数据 reset 提示 + 作者主页链接。
 * 仅在 DEMO_MODE=1 时渲染。Server Component 直接读 env，避免水合开销。
 */

import { isDemoMode, DEMO_RESET_INTERVAL_HOURS } from '@/lib/demo-mode'

const AUTHOR_URL = process.env.DEMO_AUTHOR_URL || ''  // 例如 'https://your-name.com'
const AUTHOR_LABEL = process.env.DEMO_AUTHOR_LABEL || '作者主页'

export default function DemoBanner() {
  if (!isDemoMode()) return null
  return (
    <div className="bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-[12.5px] py-1.5 px-4 flex items-center justify-center gap-2 flex-wrap">
      <span className="font-medium">📍 作品集演示版</span>
      <span className="opacity-80">·</span>
      <span className="opacity-90">数据每 {DEMO_RESET_INTERVAL_HOURS} 小时自动重置</span>
      <span className="opacity-80">·</span>
      <span className="opacity-90">AI 调用有限额（防刷）</span>
      {AUTHOR_URL && (
        <>
          <span className="opacity-80">·</span>
          <a
            href={AUTHOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 hover:opacity-80"
          >
            {AUTHOR_LABEL} →
          </a>
        </>
      )}
    </div>
  )
}
