'use client'

import { useState } from 'react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useConfirm } from '@/components/ui'

interface Template {
  id: number
  name: string
  description: string
  tone: string
  prompt_text: string
  is_default: number
  created_at: string
  updated_at: string
}

export default function ReportTemplatesPage() {
  const confirm = useConfirm()
  const { data: templates = [], loading, error: loadError, refetch, setData: setTemplates } = useApi<Template[]>('/api/report-templates')
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<number | null>(null)
  const [showAdd, setShowAdd] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', tone: '', prompt_text: '' })

  const handleAdd = async () => {
    if (!form.name || !form.prompt_text) { setError('名称和提示词不能为空'); return }
    try {
      await apiSend('/api/report-templates', 'POST', form)
      setShowAdd(false)
      setForm({ name: '', description: '', tone: '', prompt_text: '' })
      refetch()
    } catch (err) { setError(errorMessage(err, '新增失败')) }
  }

  const handleUpdate = async (id: number) => {
    const t = templates.find(t => t.id === id)
    if (!t) return
    try {
      await apiSend(`/api/report-templates/${id}`, 'PUT', { name: t.name, description: t.description, tone: t.tone, prompt_text: t.prompt_text })
      setEditing(null)
      refetch()
    } catch (err) { setError(errorMessage(err, '更新失败')) }
  }

  const handleSetDefault = async (id: number) => {
    try {
      await apiSend(`/api/report-templates/${id}`, 'PUT', { set_default: true })
      refetch()
    } catch (err) { setError(errorMessage(err, '设置失败')) }
  }

  const handleDelete = async (id: number) => {
    if (!(await confirm({ message: '确定要删除这个模板吗？', danger: true }))) return
    try {
      await apiSend(`/api/report-templates/${id}`, 'DELETE')
      refetch()
    } catch (err) { setError(errorMessage(err, '删除失败')) }
  }

  const updateField = (id: number, field: string, value: string) => {
    setTemplates(prev => (prev || []).map(t => t.id === id ? { ...t, [field]: value } : t))
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-4xl mx-auto px-4">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-n-900 mb-2">周报模板管理</h1>
          <p className="text-n-600">管理家长周报的 AI 生成模板</p>
          <a href="/parent-reports" className="text-teacher-fg hover:text-info text-sm font-medium mt-2 inline-block">← 返回周报列表</a>
        </div>

        {(error || loadError) && (
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4 mb-6">
            <p className="text-danger">{error || loadError}</p>
            <button onClick={() => setError('')} className="text-danger hover:text-danger text-sm mt-1">关闭</button>
          </div>
        )}

        {/* 新增模板 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-n-900">模板列表</h2>
            <button onClick={() => setShowAdd(!showAdd)}
              className="px-4 py-2 bg-teacher text-white rounded-lg hover:bg-teacher-fg text-sm font-medium">
              {showAdd ? '取消' : '新增模板'}
            </button>
          </div>

          {showAdd && (
            <div className="border-t pt-4 space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <input placeholder="模板名称" value={form.name} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                  className="px-3 py-2 border border-n-300 rounded-md text-sm" />
                <input placeholder="描述（可选）" value={form.description} onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                  className="px-3 py-2 border border-n-300 rounded-md text-sm" />
                <input placeholder="语气风格（可选）" value={form.tone} onChange={e => setForm(p => ({ ...p, tone: e.target.value }))}
                  className="px-3 py-2 border border-n-300 rounded-md text-sm" />
              </div>
              <textarea placeholder="提示词内容（AI 生成时会结合此模板和学生数据）" value={form.prompt_text}
                onChange={e => setForm(p => ({ ...p, prompt_text: e.target.value }))}
                className="w-full h-24 px-3 py-2 border border-n-300 rounded-md text-sm" />
              <button onClick={handleAdd}
                className="px-4 py-2 bg-success text-white rounded-md hover:opacity-90 text-sm font-medium">保存</button>
            </div>
          )}
        </div>

        {/* 模板列表 */}
        {loading ? (
          <div className="py-8 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        ) : templates.length === 0 ? (
          <p className="text-n-500 text-center py-4">暂无模板</p>
        ) : (
          <div className="space-y-4">
            {templates.map(t => (
              <div key={t.id} className="bg-white rounded-lg border border-n-200 p-6">
                {editing === t.id ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <input value={t.name} onChange={e => updateField(t.id, 'name', e.target.value)}
                        className="px-3 py-2 border border-n-300 rounded-md text-sm" />
                      <input value={t.description} onChange={e => updateField(t.id, 'description', e.target.value)}
                        className="px-3 py-2 border border-n-300 rounded-md text-sm" />
                      <input value={t.tone} onChange={e => updateField(t.id, 'tone', e.target.value)}
                        className="px-3 py-2 border border-n-300 rounded-md text-sm" />
                    </div>
                    <textarea value={t.prompt_text} onChange={e => updateField(t.id, 'prompt_text', e.target.value)}
                      className="w-full h-24 px-3 py-2 border border-n-300 rounded-md text-sm" />
                    <div className="flex gap-2">
                      <button onClick={() => handleUpdate(t.id)}
                        className="px-3 py-1.5 bg-success text-white rounded-md hover:opacity-90 text-sm">保存</button>
                      <button onClick={() => setEditing(null)}
                        className="px-3 py-1.5 border border-n-300 text-n-700 rounded-md hover:bg-n-50 text-sm">取消</button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-3">
                        <h3 className="font-bold text-n-900">{t.name}</h3>
                        {t.is_default === 1 && (
                          <span className="px-2 py-0.5 bg-info-soft text-info rounded-full text-xs font-medium">默认</span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => setEditing(t.id)}
                          className="text-teacher-fg hover:text-info text-sm">编辑</button>
                        {t.is_default !== 1 && (
                          <>
                            <button onClick={() => handleSetDefault(t.id)}
                              className="text-success hover:text-success text-sm">设为默认</button>
                            <button onClick={() => handleDelete(t.id)}
                              className="text-danger hover:text-danger text-sm">删除</button>
                          </>
                        )}
                      </div>
                    </div>
                    {t.description && <p className="text-sm text-n-600 mb-2">{t.description}</p>}
                    {t.tone && <p className="text-xs text-n-500 mb-2">语气风格：{t.tone}</p>}
                    <p className="text-sm text-n-700 bg-n-50 p-3 rounded whitespace-pre-wrap">{t.prompt_text}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
