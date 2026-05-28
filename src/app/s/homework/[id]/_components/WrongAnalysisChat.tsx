'use client'

import { useState, useEffect } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import type { ChatMessage } from './shared'

// ── 错题 AI 多轮答疑（Feature ②）─────────────────────────────
// 在错题解析下方的可折叠"继续问 AI"小组件。展开时拉一次历史并缓存到本组件 state，
// 之后只在用户发送新问题时增量更新，不每次 render 都拉。
export function WrongAnalysisChat({ answerId }: { answerId: number }) {
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  // 首次展开时拉历史
  useEffect(() => {
    if (!open || loaded || loadingHistory) return
    setLoadingHistory(true)
    fetch(`/api/student/wrong-analysis/chat?answer_id=${answerId}`)
      .then(r => r.ok ? r.json() : { messages: [] })
      .then(data => {
        setMessages(data.messages || [])
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
      .finally(() => setLoadingHistory(false))
  }, [open, loaded, loadingHistory, answerId])

  const send = async () => {
    const q = input.trim()
    if (!q || sending) return
    if (q.length > 1000) { setError('单条问题不能超过 1000 字'); return }
    setSending(true)
    setError('')
    try {
      const res = await fetch('/api/student/wrong-analysis/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answer_id: answerId, question: q }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || '发送失败')
      } else {
        setMessages(prev => [...prev, data.user_message, data.assistant_message])
        setInput('')
      }
    } catch {
      setError('网络错误，请重试')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="mt-2">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-3 py-2 bg-ai-soft/60 hover:bg-ai-soft text-ai-fg rounded-lg text-xs font-medium transition"
      >
        <span>继续问 AI（{messages.length} 条对话）</span>
        <span className="text-ai-fg/70">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {loadingHistory && messages.length === 0 ? (
            <div className="text-center py-3 text-xs text-n-400">
              <Loader2 className="inline animate-spin mr-1" size={12} />加载中...
            </div>
          ) : messages.length === 0 ? (
            <div className="text-center py-2 text-xs text-n-400">还没有问过 AI，下面输入你的疑问</div>
          ) : (
            messages.map(m => (
              <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start items-start gap-2'}>
                {m.role === 'assistant' && (
                  <div className="flex-shrink-0 w-6 h-6 rounded-full bg-ai-soft flex items-center justify-center mt-0.5">
                    <Sparkles size={12} className="text-ai" />
                  </div>
                )}
                <div
                  className={
                    m.role === 'user'
                      ? 'bg-student-soft text-student-fg px-3 py-2 rounded-2xl rounded-tr-sm max-w-[80%] text-[13px] leading-relaxed whitespace-pre-line break-words border border-student/20'
                      : 'bg-ai-soft text-ai-fg px-3 py-2 rounded-2xl rounded-tl-sm max-w-[85%] text-[13px] leading-relaxed whitespace-pre-line break-words border border-ai/20'
                  }
                >
                  {m.content}
                </div>
              </div>
            ))
          )}
          {error && <div className="text-xs text-danger px-1">{error}</div>}
          <div className="flex gap-2 items-end">
            <textarea
              value={input}
              onChange={e => setInput(e.target.value)}
              placeholder="还有什么不懂的？继续问..."
              rows={2}
              maxLength={1000}
              disabled={sending}
              className="flex-1 px-3 py-2 border border-n-200 rounded-lg text-sm bg-white outline-none focus:border-ai resize-none disabled:bg-n-50"
            />
            <button
              onClick={send}
              disabled={sending || !input.trim()}
              className="h-10 px-4 bg-ai text-white rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50 transition flex items-center gap-1"
            >
              {sending ? <Loader2 className="animate-spin" size={14} /> : '提问'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
