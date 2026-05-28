'use client'

/**
 * 错题详情区块（含错因标注编辑）。错因编辑相关的局部 state 完全内聚在此组件，
 * 保存成功后通过 onSaved 通知 page.tsx 重新拉取画像数据。
 */

import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { ErrorTagChip, useToast } from '@/components/ui'
import { apiSend, errorMessage } from '@/lib/api-client'
import type { WrongQuestion } from './shared'
import { ERROR_REASON_OPTIONS } from './shared'

interface WrongQuestionListProps {
  wrongQuestions: WrongQuestion[]
  onSaved: () => void
}

export function WrongQuestionList({ wrongQuestions, onSaved }: WrongQuestionListProps) {
  const toast = useToast()
  const [editingErrorReason, setEditingErrorReason] = useState<number | null>(null)
  const [errorReasonForm, setErrorReasonForm] = useState({ primary: '', secondary: '', explanation: '' })

  const handleStartEditErrorReason = (wq: WrongQuestion) => {
    setEditingErrorReason(wq.answer_id)
    setErrorReasonForm({
      primary: wq.teacher_confirmed_error_reason || wq.primary_error_reason || '',
      secondary: wq.secondary_error_reason || '',
      explanation: wq.error_reason_explanation || '',
    })
  }

  const handleSaveErrorReason = async (answerId: number) => {
    try {
      await apiSend(`/api/objective-submissions/${answerId}/error-reason`, 'PUT', {
        primaryErrorReason: errorReasonForm.primary,
        secondaryErrorReason: errorReasonForm.secondary,
        explanation: errorReasonForm.explanation,
      })
      setEditingErrorReason(null); onSaved()
    } catch (err: unknown) { toast(errorMessage(err, '保存错因失败'), 'error') }
  }

  return (
    <section className="card">
      <header className="px-5 h-12 border-b border-n-200 flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-n-900">错题详情</h2>
        <span className="text-[11.5px] text-n-500 tabular">共 <span className="font-mono">{wrongQuestions.length}</span> 题</span>
      </header>
      {wrongQuestions.length === 0 ? (
        <p className="text-n-400 text-center py-10 text-[13px]">暂无错题记录</p>
      ) : (
        <div className="divide-y divide-n-150">
          {wrongQuestions.map(wq => (
            <div key={wq.answer_id} className="p-5">
              <div className="flex items-start justify-between gap-3 mb-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="chip bg-info-soft text-info">
                    {wq.question_type === 'choice' ? '选择题' : '填空题'}
                  </span>
                  {wq.knowledge_point ? <span className="chip bg-teacher-soft text-teacher-fg">{wq.knowledge_point}</span> : null}
                </div>
                <span className="text-[11px] text-n-400 shrink-0 font-mono tabular">
                  {wq.homework_title} · {wq.submitted_at?.slice(5, 10)}
                </span>
              </div>

              <p className="text-[13.5px] text-n-800 mb-2 leading-relaxed">{wq.question_text}</p>

              {wq.question_type === 'choice' && wq.options ? (() => {
                try {
                  const opts = JSON.parse(wq.options)
                  return (
                    <div className="text-[12px] text-n-600 mb-3 flex flex-wrap gap-3">
                      {opts.map((o: string, i: number) => <span key={i}>{o}</span>)}
                    </div>
                  )
                } catch { return null }
              })() : null}

              <div className="flex flex-wrap gap-x-6 gap-y-1 text-[12.5px] mb-2">
                <span className="inline-flex items-center gap-1">
                  <span className="text-n-500">学生:</span>
                  <span className="text-danger font-mono tabular">{wq.student_answer || '(空)'}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="text-n-500">正确:</span>
                  <span className="text-success font-mono tabular">{wq.standard_answer}</span>
                </span>
              </div>

              {wq.explanation ? (
                <p className="text-[12px] text-n-600 mt-2 bg-n-50 px-3 py-2 rounded leading-relaxed">
                  <span className="text-n-500">解析：</span>{wq.explanation}
                </p>
              ) : null}

              {/* 错因标注 */}
              <div className="mt-3 pt-3 border-t border-n-200">
                {editingErrorReason === wq.answer_id ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={errorReasonForm.primary}
                        onChange={e => setErrorReasonForm(f => ({ ...f, primary: e.target.value }))}
                        className="h-8 px-2 rounded border border-n-200 text-[12.5px] outline-none focus:border-teacher"
                      >
                        <option value="">主错因</option>
                        {ERROR_REASON_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <select
                        value={errorReasonForm.secondary}
                        onChange={e => setErrorReasonForm(f => ({ ...f, secondary: e.target.value }))}
                        className="h-8 px-2 rounded border border-n-200 text-[12.5px] outline-none focus:border-teacher"
                      >
                        <option value="">次错因（可选）</option>
                        {ERROR_REASON_OPTIONS.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </div>
                    <textarea
                      value={errorReasonForm.explanation}
                      onChange={e => setErrorReasonForm(f => ({ ...f, explanation: e.target.value }))}
                      rows={2}
                      placeholder="选择该错因的理由（可选）"
                      className="w-full px-2 py-1.5 rounded border border-n-200 text-[12.5px] outline-none focus:border-teacher resize-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setEditingErrorReason(null)} className="h-7 px-2.5 text-[12px] text-n-600 hover:text-n-800">取消</button>
                      <button onClick={() => handleSaveErrorReason(wq.answer_id)} className="h-7 px-2.5 bg-teacher text-white text-[12px] rounded hover:opacity-90">保存</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11.5px] text-n-500">错因</span>
                      {(wq.teacher_confirmed_error_reason || wq.primary_error_reason) ? (
                        <>
                          <ErrorTagChip>{wq.teacher_confirmed_error_reason || wq.primary_error_reason || ''}</ErrorTagChip>
                          {wq.secondary_error_reason ? <ErrorTagChip>{wq.secondary_error_reason}</ErrorTagChip> : null}
                          <span className="text-[10.5px] text-n-400">
                            {wq.teacher_confirmed_error_reason ? '教师确认' : wq.error_reason_source === 'ai' ? 'AI 标注' : ''}
                          </span>
                        </>
                      ) : <span className="text-[11.5px] text-n-400">未标注</span>}
                    </div>
                    <button
                      onClick={() => handleStartEditErrorReason(wq)}
                      className="inline-flex items-center gap-1 text-[12px] text-teacher-fg hover:underline"
                    >
                      <Pencil size={11} /> {wq.primary_error_reason ? '修改' : '标注'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
