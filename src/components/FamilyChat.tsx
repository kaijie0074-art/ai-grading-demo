'use client'

// item 20: 家校留言会话——教师端 / 家长端共用的对话视图
import { useState, useRef, useEffect } from 'react'
import { Send, Loader2 } from 'lucide-react'

export interface FamilyMessage {
  id: number
  sender_role: string
  sender_name: string
  content: string
  kind: string
  created_at: string
}

// 非普通留言的小标签
const KIND_TAG: Record<string, string> = {
  practice_receipt: '✅ 陪练打卡',
  positive_moment: '🌟 鼓励',
}

interface FamilyChatProps {
  messages: FamilyMessage[]
  viewerRole: 'teacher' | 'parent'
  onSend: (content: string) => Promise<void> | void
  sending?: boolean
  loading?: boolean
  accent?: 'teacher' | 'parent'
}

export default function FamilyChat({
  messages,
  viewerRole,
  onSend,
  sending = false,
  loading = false,
  accent = 'teacher',
}: FamilyChatProps) {
  const [text, setText] = useState('')
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [messages.length])

  const ownBubble = accent === 'parent' ? 'bg-parent text-white' : 'bg-teacher text-white'
  const sendBtn = accent === 'parent' ? 'bg-parent' : 'bg-teacher'

  const handleSend = async () => {
    const t = text.trim()
    if (!t || sending) return
    await onSend(t)
    setText('')
  }

  return (
    <div className="flex flex-col">
      <div className="max-h-80 overflow-y-auto space-y-2.5 pr-1">
        {loading ? (
          <div className="py-6 text-center text-n-400 text-[12.5px]">加载留言...</div>
        ) : messages.length === 0 ? (
          <div className="py-6 text-center text-n-400 text-[12.5px]">
            还没有留言，发一条和{viewerRole === 'teacher' ? '家长' : '老师'}聊聊吧
          </div>
        ) : (
          messages.map(m => {
            const own = m.sender_role === viewerRole
            const tag = KIND_TAG[m.kind]
            return (
              <div key={m.id} className={`flex ${own ? 'justify-end' : 'justify-start'}`}>
                <div className="max-w-[78%]">
                  <div className={`text-[10.5px] text-n-400 mb-0.5 ${own ? 'text-right' : ''}`}>
                    {m.sender_name} · {m.created_at.replace('T', ' ').slice(5, 16)}
                  </div>
                  <div
                    className={`rounded-2xl px-3 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                      own ? ownBubble : 'bg-n-100 text-n-800'
                    }`}
                  >
                    {tag ? (
                      <div className={`text-[10.5px] mb-0.5 ${own ? 'text-white/80' : 'text-n-500'}`}>{tag}</div>
                    ) : null}
                    {m.content}
                  </div>
                </div>
              </div>
            )
          })
        )}
        <div ref={endRef} />
      </div>
      <div className="mt-3 flex items-end gap-2">
        <textarea
          value={text}
          onChange={e => setText(e.target.value)}
          rows={2}
          placeholder="写下你想说的话..."
          className="flex-1 px-3 py-2 rounded-lg border border-n-200 text-[13px] outline-none focus:border-n-400 resize-none"
        />
        <button
          type="button"
          onClick={handleSend}
          disabled={sending || !text.trim()}
          className={`h-9 px-3.5 rounded-lg ${sendBtn} text-white text-[13px] inline-flex items-center gap-1.5 disabled:opacity-40 shrink-0`}
        >
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          发送
        </button>
      </div>
    </div>
  )
}
