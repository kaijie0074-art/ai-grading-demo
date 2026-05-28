'use client'

// item 4: 学生批量导入弹窗
// 教师粘贴名单（每行一个学生，可带家长邮箱），实时解析预览，一次提交全部创建。

import { useMemo, useState } from 'react'
import { Modal, Button } from '@/components/ui'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ClassOption {
  id: number
  name: string
}

interface ParsedRow {
  name: string
  parent_email: string | null
}

interface BatchImportModalProps {
  classes: ClassOption[]
  defaultClassId?: string
  onClose: () => void
  onImported: (message: string) => void
}

/**
 * 解析粘贴文本：每行一个学生。
 * 支持 "姓名" 或 "姓名,家长邮箱"（逗号 / 中文逗号 / 制表符 / 顿号分隔）。
 * 含 @ 的字段识别为邮箱，单次内同名去重。
 */
function parseText(text: string): ParsedRow[] {
  const rows: ParsedRow[] = []
  const seen = new Set<string>()
  for (const line of text.split('\n')) {
    const parts = line
      .split(/[,，、\t]/)
      .map(p => p.trim())
      .filter(Boolean)
    if (parts.length === 0) continue
    const name = parts.find(p => !p.includes('@'))
    if (!name || seen.has(name)) continue
    seen.add(name)
    const email = parts.find(p => p.includes('@')) || null
    rows.push({ name, parent_email: email })
  }
  return rows
}

export default function BatchImportModal({
  classes,
  defaultClassId = '',
  onClose,
  onImported,
}: BatchImportModalProps) {
  const [text, setText] = useState('')
  const [classId, setClassId] = useState(defaultClassId)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  const parsed = useMemo(() => parseText(text), [text])
  const withEmail = parsed.filter(r => r.parent_email).length

  async function handleImport() {
    if (parsed.length === 0) {
      setError('请先粘贴学生名单')
      return
    }
    setImporting(true)
    setError('')
    try {
      const res = await apiSend<{ message: string }>('/api/students/batch', 'POST', {
        class_id: classId ? Number(classId) : null,
        students: parsed,
      })
      onImported(res.message)
    } catch (err) {
      setError(errorMessage(err, '导入失败'))
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="批量导入学生"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button onClick={handleImport} loading={importing} disabled={parsed.length === 0}>
            {parsed.length > 0 ? `导入 ${parsed.length} 名学生` : '导入'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">导入到班级</label>
          <select
            value={classId}
            onChange={e => setClassId(e.target.value)}
            className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher text-sm"
          >
            <option value="">未分配</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">学生名单</label>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={9}
            autoFocus
            placeholder={'每行一个学生，例如：\n张三\n李四,parent@example.com\n王五'}
            className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher text-sm font-mono resize-y"
          />
          <p className="text-xs text-n-400 mt-1">
            每行一个学生；如需同时录入家长邮箱，用逗号分隔写在姓名后面。可直接从 Excel 整列粘贴。
          </p>
        </div>

        {error && <p className="text-sm text-danger">{error}</p>}

        {parsed.length > 0 && (
          <div className="bg-n-50 border border-n-200 rounded-md p-3">
            <p className="text-[12.5px] text-n-600 mb-2">
              已识别 <span className="font-semibold text-teacher-fg">{parsed.length}</span> 名学生
              {withEmail > 0 && <span className="text-n-500">（含 {withEmail} 个家长邮箱）</span>}
              <span className="text-n-400"> · 同名已存在的会自动跳过</span>
            </p>
            <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
              {parsed.map(r => (
                <span
                  key={r.name}
                  className="inline-flex items-center gap-1 px-2 py-0.5 bg-white border border-n-200 rounded text-[12px] text-n-700"
                >
                  {r.name}
                  {r.parent_email && <span className="text-n-400">✉</span>}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
