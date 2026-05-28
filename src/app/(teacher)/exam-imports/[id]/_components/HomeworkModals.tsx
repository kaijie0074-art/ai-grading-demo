'use client'

/**
 * 创建新作业 / 加入已有作业 两个 modal：纯展示型组件，表单状态与回调由 page.tsx 传入。
 */

import { ClassItem, HomeworkItem } from './shared'

interface HwForm {
  title: string
  class_id: string
  subject: string
  deadline: string
  description: string
}

interface CreateHomeworkModalProps {
  hwForm: HwForm
  setHwForm: (form: HwForm) => void
  classes: ClassItem[]
  modalError: string
  actionLoading: boolean
  onClose: () => void
  onSubmit: () => void
}

export function CreateHomeworkModal({
  hwForm,
  setHwForm,
  classes,
  modalError,
  actionLoading,
  onClose,
  onSubmit,
}: CreateHomeworkModalProps) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-bold mb-4">创建新作业</h3>
        <div className="space-y-3">
          <div>
            <label className="text-sm text-n-600">作业标题 *</label>
            <input
              value={hwForm.title}
              onChange={e => setHwForm({ ...hwForm, title: e.target.value })}
              className="w-full border rounded px-3 py-2 text-sm mt-1"
              placeholder="如：第三章单元练习"
            />
          </div>
          <div>
            <label className="text-sm text-n-600">班级 *</label>
            <select
              value={hwForm.class_id}
              onChange={e => setHwForm({ ...hwForm, class_id: e.target.value })}
              className="w-full border rounded px-3 py-2 text-sm mt-1"
            >
              <option value="">请选择班级</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-sm text-n-600">科目</label>
            <input
              value={hwForm.subject}
              onChange={e => setHwForm({ ...hwForm, subject: e.target.value })}
              className="w-full border rounded px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-sm text-n-600">截止时间</label>
            <input
              type="datetime-local"
              value={hwForm.deadline}
              onChange={e => setHwForm({ ...hwForm, deadline: e.target.value })}
              className="w-full border rounded px-3 py-2 text-sm mt-1"
            />
          </div>
          <div>
            <label className="text-sm text-n-600">说明</label>
            <textarea
              value={hwForm.description}
              onChange={e => setHwForm({ ...hwForm, description: e.target.value })}
              rows={2}
              className="w-full border rounded px-3 py-2 text-sm mt-1"
            />
          </div>
        </div>
        {modalError && <div className="text-danger text-sm mt-3">{modalError}</div>}
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 border rounded-lg text-sm hover:bg-n-50">取消</button>
          <button
            onClick={onSubmit}
            disabled={actionLoading}
            className="px-4 py-2 bg-teacher text-white rounded-lg text-sm hover:bg-teacher-fg disabled:opacity-50"
          >
            {actionLoading ? '创建中...' : '创建作业'}
          </button>
        </div>
      </div>
    </div>
  )
}

interface AddHomeworkModalProps {
  addHwId: string
  setAddHwId: (id: string) => void
  draftHomeworks: HomeworkItem[]
  modalError: string
  actionLoading: boolean
  onClose: () => void
  onSubmit: () => void
}

export function AddHomeworkModal({
  addHwId,
  setAddHwId,
  draftHomeworks,
  modalError,
  actionLoading,
  onClose,
  onSubmit,
}: AddHomeworkModalProps) {
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-bold mb-4">加入已有作业</h3>
        <div>
          <label className="text-sm text-n-600">选择草稿作业</label>
          <select
            value={addHwId}
            onChange={e => setAddHwId(e.target.value)}
            className="w-full border rounded px-3 py-2 text-sm mt-1"
          >
            <option value="">请选择作业</option>
            {draftHomeworks.map(h => (
              <option key={h.id} value={h.id}>
                {h.title}{h.class_name ? ` (${h.class_name})` : ''}{h.subject ? ` - ${h.subject}` : ''}
              </option>
            ))}
          </select>
          {draftHomeworks.length === 0 && (
            <p className="text-xs text-n-500 mt-1">暂无草稿状态的作业</p>
          )}
        </div>
        {modalError && <div className="text-danger text-sm mt-3">{modalError}</div>}
        <div className="flex justify-end gap-2 mt-5">
          <button onClick={onClose} className="px-4 py-2 border rounded-lg text-sm hover:bg-n-50">取消</button>
          <button
            onClick={onSubmit}
            disabled={actionLoading}
            className="px-4 py-2 bg-warning text-white rounded-lg text-sm hover:opacity-90 disabled:opacity-50"
          >
            {actionLoading ? '添加中...' : '添加到作业'}
          </button>
        </div>
      </div>
    </div>
  )
}
