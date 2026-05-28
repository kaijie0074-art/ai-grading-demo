'use client'

import { useState } from 'react'
import { Users } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { EmptyState } from '@/components/ui'

interface ClassItem {
  id: number
  name: string
  subject: string
  grade: string
  description: string
  student_count: number
  question_count: number
  created_at: string
}

export default function ClassesPage() {
  const { data: classes = [], loading, error: loadError, refetch } = useApi<ClassItem[]>('/api/classes')
  const [error, setError] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<ClassItem | null>(null)
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [form, setForm] = useState({ name: '', subject: '', grade: '', description: '' })

  const openCreateModal = () => {
    setEditingClass(null)
    setForm({ name: '', subject: '', grade: '', description: '' })
    setShowModal(true)
  }

  const openEditModal = (cls: ClassItem) => {
    setEditingClass(cls)
    setForm({ name: cls.name, subject: cls.subject, grade: cls.grade, description: cls.description || '' })
    setShowModal(true)
  }

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError('请填写班级名称')
      return
    }
    setSaving(true)
    setError('')
    try {
      const url = editingClass ? `/api/classes/${editingClass.id}` : '/api/classes'
      await apiSend(url, editingClass ? 'PUT' : 'POST', form)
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
      await apiSend(`/api/classes/${showDeleteConfirm.id}`, 'DELETE')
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
          <h1 className="text-3xl font-bold text-n-900 mb-2">班级管理</h1>
          <p className="text-n-600">管理教培机构的班级信息</p>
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
            <h2 className="text-lg font-bold text-n-900">班级列表</h2>
            <button
              onClick={openCreateModal}
              className="px-4 py-2 bg-teacher text-white font-medium rounded-md hover:bg-teacher-fg"
            >
              + 新增班级
            </button>
          </div>

          {loading ? (
            <div className="py-8 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
          ) : classes.length === 0 ? (
            <EmptyState
              icon={Users}
              title="还没有班级"
              description="班级用来把学生组织在一起。创建第一个班级，再往里添加学生。"
              action={{ label: '+ 新增班级', onClick: openCreateModal }}
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-n-50">
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">班级名称</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">科目</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">年级</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">说明</th>
                    <th className="px-4 py-3 text-right text-sm font-medium text-n-700">学生数</th>
                    <th className="px-4 py-3 text-right text-sm font-medium text-n-700">题目数</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">创建时间</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.map((cls) => (
                    <tr key={cls.id} className="border-t hover:bg-n-50">
                      <td className="px-4 py-3 text-sm text-n-800 font-medium">{cls.name}</td>
                      <td className="px-4 py-3 text-sm text-n-800">{cls.subject || '-'}</td>
                      <td className="px-4 py-3 text-sm text-n-800">{cls.grade || '-'}</td>
                      <td className="px-4 py-3 text-sm text-n-600 max-w-[160px] truncate" title={cls.description}>{cls.description || '-'}</td>
                      <td className="px-4 py-3 text-sm text-n-800 text-right font-mono tabular">{cls.student_count}</td>
                      <td className="px-4 py-3 text-sm text-n-800 text-right font-mono tabular">{cls.question_count}</td>
                      <td className="px-4 py-3 text-sm text-n-600 font-mono tabular">{formatDate(cls.created_at)}</td>
                      <td className="px-4 py-3 text-center">
                        <button
                          onClick={() => openEditModal(cls)}
                          className="text-teacher-fg hover:text-info text-sm font-medium mr-3"
                        >
                          编辑
                        </button>
                        <button
                          onClick={() => setShowDeleteConfirm(cls)}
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

        {/* Create/Edit Modal */}
        {showModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-lg shadow-xl max-w-md w-full p-6">
              <h3 className="text-xl font-bold text-n-900 mb-4">
                {editingClass ? '编辑班级' : '新增班级'}
              </h3>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">班级名称 *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                    placeholder="如：三年级数学提高班"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">科目</label>
                  <input
                    type="text"
                    value={form.subject}
                    onChange={(e) => setForm({ ...form, subject: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                    placeholder="如：数学"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">年级</label>
                  <input
                    type="text"
                    value={form.grade}
                    onChange={(e) => setForm({ ...form, grade: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                    placeholder="如：三年级"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">班级说明</label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full px-3 py-2 border border-n-300 rounded-md outline-none focus:border-teacher"
                    placeholder="可选，班级备注信息"
                    rows={2}
                  />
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
              <p className="text-n-700 mb-2">
                确定要删除班级 <span className="font-bold">{showDeleteConfirm.name}</span> 吗？
              </p>
              {showDeleteConfirm.student_count > 0 && (
                <p className="text-warning text-sm mb-4">
                  该班级下有 {showDeleteConfirm.student_count} 名学生，删除后学生的班级关联将被清除。
                </p>
              )}
              {showDeleteConfirm.question_count > 0 && (
                <p className="text-warning text-sm mb-4">
                  该班级下有 {showDeleteConfirm.question_count} 道题目，删除后题目将变为未分类。
                </p>
              )}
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
