'use client'

import { useState } from 'react'
import { Loader2, AlertCircle, RotateCw } from 'lucide-react'

// ============ 终测失败：重练入口 ============
// 身份只信 student_session cookie；classId / studentName 不再传给后端
export function FailedFinalCard({
  taskId, score, threshold, onRetake,
}: {
  taskId: number
  score: number
  threshold: number
  onRetake: () => void
}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const retake = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch(`/api/student/practice-tasks/${taskId}/retake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || '重置失败')
      onRetake()
    } catch (err) {
      setError(err instanceof Error ? err.message : '重置失败')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-warning-soft border border-warning/30 rounded-xl p-5 mt-4 text-center">
      <AlertCircle size={36} className="mx-auto text-warning mb-2" />
      <h2 className="text-[16px] font-semibold text-warning mb-1">终测得分 {score}/{threshold} — 还差一点</h2>
      <p className="text-[13px] text-n-700">这些知识点还没完全掌握。建议重新练一遍把易错点弄懂，再来挑战终测。</p>
      {error ? <p className="text-[12px] text-danger inline-flex items-center gap-1 mt-2"><AlertCircle size={11} /> {error}</p> : null}
      <button
        onClick={retake}
        disabled={loading}
        className="mt-3 w-full h-11 rounded-xl bg-warning text-white text-[15px] font-medium hover:opacity-90 disabled:bg-n-300 inline-flex items-center justify-center gap-1.5"
      >
        {loading ? <Loader2 size={15} className="animate-spin" /> : <RotateCw size={15} />}
        {loading ? '重置中…' : '重新练习'}
      </button>
    </div>
  )
}
