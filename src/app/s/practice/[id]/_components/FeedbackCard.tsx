'use client'

import { useState } from 'react'
import {
  ArrowRight, CheckCircle2, XCircle, Sparkles, RotateCw, MessageCircle,
} from 'lucide-react'
import { AIChatDrawer } from './AIChatDrawer'
import type { SubmitResp } from './shared'

export function FeedbackCard({
  feedback, taskId, itemIndex, onNext, onRetry,
}: {
  feedback: SubmitResp
  taskId: number
  itemIndex: number
  onNext: () => void
  onRetry: () => void
}) {
  const [chatOpen, setChatOpen] = useState(false)
  const correct = feedback.is_correct
  return (
    <div className={`rounded-xl border p-4 ${correct ? 'border-success/40 bg-success-soft' : 'border-danger/40 bg-danger-soft'}`}>
      <div className="flex items-center gap-2 mb-2">
        {correct
          ? <CheckCircle2 size={22} className="text-success" />
          : <XCircle size={22} className="text-danger" />}
        <span className={`text-[15px] font-semibold ${correct ? 'text-success' : 'text-danger'}`}>
          {correct ? '答对了！' : '答错了，再想想'}
        </span>
      </div>
      {!correct && feedback.correct_answer ? (
        <p className="text-[12.5px] text-n-700 mb-2">
          正确答案：<span className="font-medium text-n-900">{feedback.correct_answer}</span>
        </p>
      ) : null}
      {feedback.ai_explanation ? (
        <div className="bg-white/70 border border-n-200 rounded-lg p-2.5 mb-3">
          <div className="text-[11.5px] font-medium text-ai mb-1 inline-flex items-center gap-1">
            <Sparkles size={11} /> AI 解析
          </div>
          <p className="text-[12.5px] text-n-800 leading-relaxed whitespace-pre-wrap">{feedback.ai_explanation}</p>
        </div>
      ) : null}
      <div className="flex gap-2">
        <button
          onClick={() => setChatOpen(true)}
          className="h-10 px-3 rounded-lg border border-ai/40 text-ai text-[13px] font-medium hover:bg-ai-soft inline-flex items-center gap-1"
        >
          <MessageCircle size={13} /> 问 AI
        </button>
        {correct ? (
          <button
            onClick={onNext}
            className="flex-1 h-10 rounded-lg bg-success text-white text-[14px] font-medium hover:opacity-90 inline-flex items-center justify-center gap-1"
          >
            {feedback.finished_practice ? '查看完成情况' : '下一题'}
            <ArrowRight size={14} />
          </button>
        ) : (
          <button
            onClick={onRetry}
            className="flex-1 h-10 rounded-lg bg-danger text-white text-[14px] font-medium hover:opacity-90 inline-flex items-center justify-center gap-1"
          >
            <RotateCw size={13} /> 再试一次
          </button>
        )}
      </div>

      {chatOpen && (
        <AIChatDrawer
          taskId={taskId}
          itemIndex={itemIndex}
          phase="practice"
          onClose={() => setChatOpen(false)}
        />
      )}
    </div>
  )
}
