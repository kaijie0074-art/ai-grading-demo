'use client'

// item 2: 教师端通知铃铛
// 顶栏铃铛轮询未读数；点开展示最近通知，点条目跳转并标记已读。

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Bell, CheckCheck, Loader2 } from 'lucide-react'

interface NotificationItem {
  id: number
  type: string
  title: string
  body: string
  link: string
  read_at: string | null
  created_at: string
}

const POLL_MS = 45_000

function timeAgo(ts: string): string {
  const t = new Date(ts.replace(' ', 'T')).getTime()
  if (!Number.isFinite(t)) return ''
  const diff = Date.now() - t
  const min = Math.floor(diff / 60_000)
  if (min < 1) return '刚刚'
  if (min < 60) return `${min} 分钟前`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} 小时前`
  const day = Math.floor(hr / 24)
  return `${day} 天前`
}

export default function NotificationBell() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<NotificationItem[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)
  const wrapRef = useRef<HTMLDivElement | null>(null)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications')
      if (!res.ok) return
      const data = await res.json()
      setItems(data.notifications || [])
      setUnread(data.unread || 0)
    } catch {
      /* 通知是旁路功能，拉取失败静默 */
    }
  }, [])

  // 首次加载 + 轮询
  useEffect(() => {
    load()
    const timer = setInterval(load, POLL_MS)
    return () => clearInterval(timer)
  }, [load])

  // 打开面板时刷新一次
  useEffect(() => {
    if (open) load()
  }, [open, load])

  // 点击外部关闭
  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  async function markAllRead() {
    setLoading(true)
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read-all' }),
      })
      setUnread(0)
      setItems(prev => prev.map(n => ({ ...n, read_at: n.read_at || new Date().toISOString() })))
    } catch {
      /* ignore */
    }
    setLoading(false)
  }

  async function openItem(n: NotificationItem) {
    setOpen(false)
    if (!n.read_at) {
      setUnread(u => Math.max(0, u - 1))
      setItems(prev => prev.map(x => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x)))
      fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'read', id: n.id }),
      }).catch(() => {})
    }
    if (n.link) router.push(n.link)
  }

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        className="w-8 h-8 rounded hover:bg-n-100 flex items-center justify-center text-n-600 relative"
        aria-label="通知"
      >
        <Bell size={16} strokeWidth={1.75} />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-danger text-white text-[10px] font-semibold flex items-center justify-center">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-80 bg-white border border-n-200 rounded-lg shadow-overlay z-30 overflow-hidden">
          <div className="flex items-center justify-between px-4 h-11 border-b border-n-200">
            <span className="text-[13px] font-semibold text-n-900">通知</span>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                disabled={loading}
                className="text-[12px] text-teacher-fg hover:underline inline-flex items-center gap-1 disabled:opacity-60"
              >
                {loading ? <Loader2 size={12} className="animate-spin" /> : <CheckCheck size={12} />}
                全部已读
              </button>
            )}
          </div>
          <div className="max-h-[360px] overflow-y-auto">
            {items.length === 0 ? (
              <div className="px-4 py-10 text-center text-[12.5px] text-n-400">暂无通知</div>
            ) : (
              items.map(n => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => openItem(n)}
                  className={`w-full text-left px-4 py-3 border-b border-n-100 last:border-0 hover:bg-n-50 transition flex gap-2.5 ${
                    n.read_at ? '' : 'bg-teacher-soft/30'
                  }`}
                >
                  <span
                    className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                      n.read_at ? 'bg-transparent' : 'bg-teacher'
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] text-n-900 font-medium truncate">{n.title}</span>
                    {n.body && <span className="block text-[12px] text-n-500 mt-0.5 line-clamp-2">{n.body}</span>}
                    <span className="block text-[11px] text-n-400 mt-1">{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
