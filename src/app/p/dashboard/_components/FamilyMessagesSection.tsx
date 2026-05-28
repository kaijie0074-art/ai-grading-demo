'use client'

// item 20: 家长仪表盘的家校留言会话区
import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'
import FamilyChat, { type FamilyMessage } from '@/components/FamilyChat'

export default function FamilyMessagesSection({
  classId,
  studentName,
  token,
  viewCode,
}: {
  classId: string
  studentName: string
  /** Wave2-A2: parent_session token 优先 */
  token: string
  /** 旧客户端兜底 */
  viewCode: string
}) {
  const toast = useToast()
  // 鉴权：token 优先，view_code 兜底
  const authQuery = token
    ? `token=${encodeURIComponent(token)}`
    : `class_id=${classId}&student_name=${encodeURIComponent(studentName)}&view_code=${encodeURIComponent(viewCode)}`
  const url = `/api/parent/messages?${authQuery}`
  const { data, loading, refetch } = useApi<{ messages: FamilyMessage[] }>(url)
  const [sending, setSending] = useState(false)

  const send = async (content: string) => {
    setSending(true)
    try {
      const payload: Record<string, unknown> = { content }
      if (token) {
        payload.token = token
      } else {
        payload.class_id = Number(classId)
        payload.student_name = studentName
        payload.view_code = viewCode
      }
      await apiSend('/api/parent/messages', 'POST', payload)
      refetch()
    } catch (err) {
      toast(errorMessage(err, '发送失败'), 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="px-4">
      <div className="flex items-baseline justify-between mb-2.5">
        <h2 className="text-[15px] font-serif font-semibold text-n-900 inline-flex items-center gap-1.5">
          <MessageSquare size={13} className="text-parent" /> 家校留言
        </h2>
      </div>
      <div className="bg-white border border-n-200 rounded-2xl p-4">
        <FamilyChat
          messages={data?.messages || []}
          viewerRole="parent"
          onSend={send}
          sending={sending}
          loading={loading}
          accent="parent"
        />
      </div>
    </section>
  )
}
