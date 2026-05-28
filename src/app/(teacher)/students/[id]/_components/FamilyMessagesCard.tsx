'use client'

// item 20: 教师学生详情页的家校留言会话卡
import { useState } from 'react'
import { MessageSquare } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'
import FamilyChat, { type FamilyMessage } from '@/components/FamilyChat'

export default function FamilyMessagesCard({ studentId }: { studentId: number }) {
  const toast = useToast()
  const { data, loading, refetch } = useApi<{ messages: FamilyMessage[] }>(
    `/api/teacher/family-messages?student_id=${studentId}`,
  )
  const [sending, setSending] = useState(false)

  const send = async (content: string) => {
    setSending(true)
    try {
      await apiSend('/api/teacher/family-messages', 'POST', { student_id: studentId, content })
      refetch()
    } catch (err) {
      toast(errorMessage(err, '发送失败'), 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
      <h2 className="text-lg font-bold text-n-900 mb-1 inline-flex items-center gap-1.5">
        <MessageSquare size={16} className="text-teacher" /> 家校留言
      </h2>
      <p className="text-sm text-n-500 mb-3">与家长就这名学生的学习多轮沟通，陪练打卡 / 鼓励也会出现在这里。</p>
      <FamilyChat
        messages={data?.messages || []}
        viewerRole="teacher"
        onSend={send}
        sending={sending}
        loading={loading}
        accent="teacher"
      />
    </div>
  )
}
