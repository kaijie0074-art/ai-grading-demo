'use client'

import { useState } from 'react'
import { GraduationCap, Upload } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { EmptyState, useToast } from '@/components/ui'
import BatchImportModal from './_components/BatchImportModal'

interface StudentItem {
  id: number
  name: string
  class_id: number | null
  class_name: string | null
  parent_view_code: string | null
  parent_email: string | null
  login_pin: string | null
  created_at: string
}

interface ClassOption {
  id: number
  name: string
}

export default function StudentsPage() {
  const toast = useToast()
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [showBatch, setShowBatch] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<StudentItem | null>(null)
  const [editingStudent, setEditingStudent] = useState<StudentItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState({ name: '', class_id: '', parent_email: '' })
  const [filterClass, setFilterClass] = useState('')
  const [copiedCode, setCopiedCode] = useState<number | null>(null)

  const { data: classes = [] } = useApi<ClassOption[]>('/api/classes')
  const { data: students = [], loading, error: loadError, refetch } = useApi<StudentItem[]>(
    filterClass ? `/api/students?class_id=${filterClass}` : '/api/students',
  )

  const openCreateModal = () => {
    setEditingStudent(null)
    setForm({ name: '', class_id: '', parent_email: '' })
    setShowModal(true)
  }

  const openEditModal = (student: StudentItem) => {
    setEditingStudent(student)
    setForm({
      name: student.name,
      class_id: student.class_id ? String(student.class_id) : '',
      parent_email: student.parent_email || '',
    })
    setShowModal(true)
  }

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('请填写学生姓名')
      return
    }
    setSaving(true)
    setError('')
    try {
      const url = editingStudent ? `/api/students/${editingStudent.id}` : '/api/students'
      await apiSend(url, editingStudent ? 'PUT' : 'POST', {
        name: form.name,
        class_id: form.class_id ? parseInt(form.class_id) : null,
        parent_email: form.parent_email.trim(),
      })
      setShowModal(false)
      refetch()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!showDeleteConfirm) return
    setDeleting(true)
    setError('')
    try {
      await apiSend(`/api/students/${showDeleteConfirm.id}`, 'DELETE')
      setShowDeleteConfirm(null)
      refetch()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setDeleting(false)
    }
  }

  const formatDate = (dateStr: string) => {
    return new Date(dateStr + 'Z').toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-4xl mx-auto px-4">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-n-900 mb-2">学生管理</h1>
          <p className="text-n-600">管理教培机构的学生信息</p>
        </div>

        {(error || loadError) && (
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4 mb-6">
            <p className="text-danger">{error || loadError}</p>
            <button onClick={() => setError('')} className="text-danger hover:text-danger text-sm mt-1">
              关闭
            </button>
          </div>
        )}

        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-bold text-n-900">学生列表</h2>
            <div className="flex items-center gap-3">
              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="px-3 py-1 border border-n-300 rounded-md text-sm"
              >
                <option value="">全部班级</option>
                {classes.map((cls) => (
                  <option key={cls.id} value={cls.id}>{cls.name}</option>
                ))}
              </select>
              <button
                onClick={() => setShowBatch(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-n-300 text-n-700 font-medium rounded-md hover:bg-n-50"
              >
                <Upload size={14} /> 批量导入
              </button>
              <button
                onClick={openCreateModal}
                className="px-4 py-2 bg-teacher text-white font-medium rounded-md hover:bg-teacher-fg"
              >
                + 新增学生
              </button>
            </div>
          </div>

          {loading ? (
            <div className="py-8 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
          ) : students.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title={filterClass ? '该班级下暂无学生' : '还没有学生'}
              description={
                filterClass
                  ? '换个班级筛选，或往这个班级里添加学生。'
                  : '录入学生名单后，就能给他们布置作业、生成家长报告。'
              }
              action={{ label: '+ 新增学生', onClick: openCreateModal }}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-n-50">
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">姓名</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">所属班级</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">家长查看码</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">登录 PIN</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">创建时间</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((student) => (
                    <tr key={student.id} className="border-t hover:bg-n-50">
                      <td className="px-4 py-3 text-sm text-n-800 font-medium">{student.name}</td>
                      <td className="px-4 py-3 text-sm text-n-800">
                        {student.class_name || <span className="text-n-400">未分配</span>}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {student.parent_view_code ? (
                          <div className="flex items-center gap-2">
                            <span className="font-mono tabular text-n-800 tracking-wider">{student.parent_view_code}</span>
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(student.parent_view_code || '')
                                setCopiedCode(student.id)
                                setTimeout(() => setCopiedCode(null), 2000)
                              }}
                              className="text-teacher-fg hover:text-info text-xs"
                            >
                              {copiedCode === student.id ? '已复制' : '复制'}
                            </button>
                          </div>
                        ) : (
                          <span className="text-n-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm">
                        {student.login_pin ? (
                          <span className="font-mono tabular text-n-800 tracking-wider">{student.login_pin}</span>
                        ) : (
                          <span className="text-n-400">-</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-n-600">{formatDate(student.created_at)}</td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => openEditModal(student)}
                          className="text-teacher-fg hover:text-info text-sm font-medium mr-3"
                        >
                          编辑
                        </button>
                        <button
                          onClick={() => setShowDeleteConfirm(student)}
                          className="text-danger hover:text-danger text-sm font-medium"
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* item 4: 批量导入弹窗 */}
        {showBatch && (
          <BatchImportModal
            classes={classes}
            defaultClassId={filterClass}
            onClose={() => setShowBatch(false)}
            onImported={(msg) => {
              setShowBatch(false)
              toast(msg, 'success')
              refetch()
            }}
          />
        )}

        {/* Create/Edit Modal */}
        {showModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-xl font-bold text-n-900 mb-4">
                {editingStudent ? '编辑学生' : '新增学生'}
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">姓名 *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                    placeholder="请输入学生姓名"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">所属班级</label>
                  <select
                    value={form.class_id}
                    onChange={(e) => setForm({ ...form, class_id: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                  >
                    <option value="">未分配</option>
                    {classes.map((cls) => (
                      <option key={cls.id} value={cls.id}>{cls.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">家长邮箱（可选）</label>
                  <input
                    type="email"
                    value={form.parent_email}
                    onChange={(e) => setForm({ ...form, parent_email: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                    placeholder="例如：parent@example.com"
                  />
                  <p className="text-xs text-n-400 mt-1">填写后周报状态改为"已发送"时会自动发送邮件通知家长</p>
                </div>
              </div>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowModal(false)}
                  className="flex-1 px-4 py-2 border border-n-300 text-n-700 rounded-md hover:bg-n-50"
                >
                  取消
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-teacher text-white rounded-md hover:bg-teacher-fg disabled:bg-n-300 disabled:cursor-not-allowed"
                >
                  {saving ? '保存中...' : '保存'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete Confirm Modal */}
        {showDeleteConfirm && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-xl font-bold text-n-900 mb-4">确认删除</h3>
              <p className="text-n-700">
                确定要删除学生 <span className="font-bold">{showDeleteConfirm.name}</span> 吗？
              </p>
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => setShowDeleteConfirm(null)}
                  className="flex-1 px-4 py-2 border border-n-300 text-n-700 rounded-md hover:bg-n-50"
                >
                  取消
                </button>
                <button
                  onClick={handleDelete}
                  disabled={deleting}
                  className="flex-1 px-4 py-2 bg-danger text-white rounded-md hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                >
                  {deleting ? '删除中...' : '确认删除'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
