'use client'

import { useState } from 'react'
import { Loader2, MessageCircle, Send, X } from 'lucide-react'
import type { ChatMsg } from './shared'

// ============ AI 多轮问答 Drawer ============
// 身份只信 student_session cookie；classId / studentName 不再传给后端
export function AIChatDrawer({
  taskId, itemIndex, phase, onClose,
}: {
  taskId: number
  itemIndex: number
  phase: 'practice' | 'final'
  onClose: () => void
}) {
  const [messages, setMessages] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const send = async () => {
    const text = input.trim()
    if (!text || sending) return
    setError('')
    const userMsg: ChatMsg = { role: 'user', content: text }
    const newMessages = [...messages, userMsg]
    setMessages(newMessages)
    setInput('')
    setSending(true)
    try {
      const res = await fetch(`/api/student/practice-tasks/${taskId}/ai-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          item_index: itemIndex,
          phase,
          history: messages,
          new_message: text,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '请求失败')
      setMessages(prev => [...prev, { role: 'assistant', content: data.reply || '' }])
    } catch (err) {
      setError(err instanceof Error ? err.message : '请求失败')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40" />
      <div
        className="relative w-full max-w-md mx-auto bg-white rounded-t-2xl shadow-2xl flex flex-col"
        style={{ maxHeight: '85vh' }}
        onClick={e => e.stopPropagation()}
      >
        <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between shrink-0">
          <h3 className="text-[14px] font-semibold text-n-900 inline-flex items-center gap-1.5">
            <MessageCircle size={15} className="text-ai" /> 问 AI 老师
          </h3>
          <button onClick={onClose} className="text-n-400 hover:text-n-700"><X size={18} /></button>
        </header>

        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5">
          {messages.length === 0 && (
            <div className="text-center text-[12px] text-n-400 py-6">
              <MessageCircle size={28} className="mx-auto text-n-300 mb-1.5" />
              <p>就这道题问 AI 老师任何问题</p>
              <p className="mt-0.5">例如：&quot;这一步为什么这样推？&quot;</p>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-[13px] whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-student text-white rounded-tr-sm'
                  : 'bg-n-100 text-n-800 rounded-tl-sm'
              }`}>
                {m.content}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-n-100 rounded-2xl px-3 py-2 text-[12.5px] text-n-500 inline-flex items-center gap-1.5">
                <Loader2 size={11} className="animate-spin" /> AI 正在回复…
              </div>
            </div>
          )}
          {error && (
            <div className="text-[12px] text-danger text-center">{error}</div>
          )}
        </div>

        <div className="border-t border-n-200 p-2.5 flex gap-2 items-end shrink-0">
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send() }
            }}
            placeholder="问 AI 一道题任何问题…（⌘+Enter 发送）"
            rows={2}
            className="flex-1 px-2.5 py-1.5 rounded-lg border border-n-200 text-[13px] focus:border-ai outline-none resize-none"
          />
          <button
            onClick={send}
            disabled={sending || !input.trim()}
            className="h-9 px-3 rounded-lg bg-ai text-white text-[12.5px] hover:opacity-90 disabled:bg-n-300 inline-flex items-center gap-1 shrink-0"
          >
            {sending ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}
            发送
          </button>
        </div>
      </div>
    </div>
  )
}
