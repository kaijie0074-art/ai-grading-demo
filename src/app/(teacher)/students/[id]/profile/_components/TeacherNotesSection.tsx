'use client'

/**
 * 画像页底部区块：练习/复习统计、教师备注（增删）、跟进任务列表。
 * 备注与跟进任务的 state、fetch 完全内聚在此组件，studentId 通过 props 传入。
 */

import { useState } from 'react'
import Link from 'next/link'
import { Plus, Trash2 } from 'lucide-react'
import { StatusChip, useToast, useConfirm } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import type { ProfileData, TeacherNote, FollowUpTask } from './shared'
import { SmallStatBox } from './shared'

interface TeacherNotesSectionProps {
  studentId: string
  data: ProfileData
}

export function TeacherNotesSection({ studentId, data }: TeacherNotesSectionProps) {
  const toast = useToast()
  const confirm = useConfirm()
  const [newNote, setNewNote] = useState('')
  const [addingNote, setAddingNote] = useState(false)

  const { data: notesData, refetch: fetchNotes } = useApi<TeacherNote[]>(
    `/api/teacher/student-profile/notes?studentId=${studentId}`,
  )
  const notes = Array.isArray(notesData) ? notesData : []

  const { data: followUpData } = useApi<{ tasks?: FollowUpTask[] }>(
    `/api/follow-up-tasks?studentId=${studentId}`,
  )
  const followUpTasks = Array.isArray(followUpData?.tasks) ? followUpData!.tasks! : []

  const handleAddNote = async () => {
    if (!newNote.trim()) return
    setAddingNote(true)
    try {
      await apiSend('/api/teacher/student-profile/notes', 'POST', {
        studentId: Number(studentId),
        content: newNote.trim(),
      })
      setNewNote(''); fetchNotes()
    } catch (err: unknown) {
      toast(errorMessage(err, '添加备注失败'), 'error')
    } finally { setAddingNote(false) }
  }

  const handleDeleteNote = async (noteId: number) => {
    if (!(await confirm({ message: '确定删除这条备注？', danger: true }))) return
    try {
      await apiSend(`/api/teacher/student-profile/notes/${noteId}`, 'DELETE')
      fetchNotes()
    } catch (err: unknown) { toast(errorMessage(err, '删除备注失败'), 'error') }
  }

  return (
    <>
      {/* 练习 + 复习 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SmallStatBox
          title="练习统计"
          rows={[
            ['练习完成率', `${data.overview.practiceCompletion}%`],
            ['已完成', `${data.practiceStats.completed} / ${data.practiceStats.total}`],
            data.practiceStats.avgCorrectRate > 0 ? ['练习正确率', `${data.practiceStats.avgCorrectRate}%`] : null,
          ].filter(Boolean) as [string, string][]}
        />
        <SmallStatBox
          title="复习统计"
          rows={[
            ['复习完成率', `${data.overview.reviewCompletion}%`],
            ['已完成', `${data.reviewStats.completed} / ${data.reviewStats.total}`],
          ]}
        />
      </div>

      {/* 教师备注 */}
      <section className="card">
        <header className="px-5 h-12 border-b border-n-200 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-n-900">教师备注</h2>
          <span className="text-[11.5px] text-n-500">{notes.length} 条</span>
        </header>
        <div className="p-5">
          <div className="flex gap-2 mb-4">
            <textarea
              value={newNote}
              onChange={e => setNewNote(e.target.value)}
              placeholder="输入备注内容..."
              rows={2}
              className="flex-1 px-3 py-2 rounded border border-n-200 text-[13px] outline-none focus:border-teacher resize-none"
            />
            <button
              onClick={handleAddNote}
              disabled={addingNote || !newNote.trim()}
              className="self-start inline-flex items-center gap-1 h-9 px-3 rounded bg-teacher text-white text-[12.5px] hover:opacity-90 disabled:opacity-50"
            >
              <Plus size={13} /> 添加
            </button>
          </div>
          {notes.length === 0 ? (
            <p className="text-n-400 text-center py-4 text-[13px]">暂无备注</p>
          ) : (
            <ul className="space-y-2">
              {notes.map(note => (
                <li key={note.id} className="flex items-start justify-between gap-3 bg-n-50 rounded-lg p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] text-n-800 leading-relaxed">{note.content}</p>
                    <p className="text-[11px] text-n-400 mt-1 font-mono tabular">{note.created_at}</p>
                  </div>
                  <button onClick={() => handleDeleteNote(note.id)} className="text-n-400 hover:text-danger shrink-0">
                    <Trash2 size={13} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 跟进任务 */}
      {followUpTasks.length > 0 ? (
        <section className="card">
          <header className="px-5 h-12 border-b border-n-200 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-n-900">跟进任务</h2>
            <Link href="/follow-up-tasks" className="text-[12.5px] text-teacher-fg hover:underline">全部 →</Link>
          </header>
          <ul className="divide-y divide-n-150">
            {followUpTasks.slice(0, 5).map(t => (
              <li key={t.id} className="px-5 py-3 flex items-center gap-3">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  t.priority === 'high' ? 'bg-danger' : t.priority === 'medium' ? 'bg-warning' : 'bg-n-300'
                }`} />
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] text-n-800 truncate">{t.title}</div>
                  {t.suggested_action ? <div className="text-[11.5px] text-teacher-fg mt-0.5 truncate">建议：{t.suggested_action}</div> : null}
                </div>
                <StatusChip status={
                  t.status === 'pending' ? '待处理' :
                  t.status === 'processing' ? '进行中' :
                  t.status === 'done' ? '已完成' : '已忽略'
                } />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}
