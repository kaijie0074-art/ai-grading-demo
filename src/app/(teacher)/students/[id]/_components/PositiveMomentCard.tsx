'use client'

// item 18: 教师主动给家长推送「正向时刻」
import { useState } from 'react'
import { Sparkles, Send, Loader2 } from 'lucide-react'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'

const TEMPLATES = [
  '今天课堂表现很积极，主动回答问题 👍',
  '最近作业完成得很认真，进步很明显',
  '这次作业全对，基础掌握得很扎实',
  '错题订正很及时，学习态度值得表扬',
]

export default function PositiveMomentCard({
  studentId,
  studentName,
}: {
  studentId: number
  studentName: string
}) {
  const toast = useToast()
  const [content, setContent] = useState('')
  const [sending, setSending] = useState(false)
  const [sentAt, setSentAt] = useState('')

  const send = async () => {
    const text = content.trim()
    if (!text) {
      toast('请填写或选择要发送的内容', 'error')
      return
    }
    setSending(true)
    try {
      const res = await apiSend<{ message: string }>('/api/teacher/positive-moment', 'POST', {
        student_id: studentId,
        content: text,
      })
      toast(res.message, 'success')
      setContent('')
      setSentAt(new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))
    } catch (err) {
      toast(errorMessage(err, '发送失败'), 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
      <h2 className="text-lg font-bold text-n-900 mb-1 inline-flex items-center gap-1.5">
        <Sparkles size={16} className="text-ai" /> 发送鼓励给家长
      </h2>
      <p className="text-sm text-n-500 mb-3">
        把 {studentName} 的闪光点告诉家长——正向反馈能让孩子更有动力。
      </p>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {TEMPLATES.map(t => (
          <button
            key={t}
            type="button"
            onClick={() => setContent(t)}
            className="text-[12px] px-2.5 py-1 rounded-full border border-n-200 text-n-600 hover:border-ai hover:text-ai-fg"
          >
            {t}
          </button>
        ))}
      </div>
      <textarea
        value={content}
        onChange={e => setContent(e.target.value)}
        rows={3}
        placeholder="写一句鼓励的话，或点上面的模板快速填入..."
        className="w-full px-3 py-2 border border-n-300 rounded-md text-sm outline-none focus:border-teacher resize-y"
      />
      <div className="flex items-center justify-between mt-3">
        <span className="text-[12px] text-success">{sentAt ? `已于 ${sentAt} 发送` : ''}</span>
        <button
          type="button"
          onClick={send}
          disabled={sending}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-teacher text-white rounded-md text-sm font-medium hover:bg-teacher-fg disabled:opacity-50"
        >
          {sending ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
          发送给家长
        </button>
      </div>
    </div>
  )
}
