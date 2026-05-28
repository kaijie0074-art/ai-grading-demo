'use client'

import { useState } from 'react'
import { logger } from '@/lib/logger'
import { useApi } from '@/hooks/useApi'
import { apiSend } from '@/lib/api-client'
import { useConfirm } from '@/components/ui'

interface ExamImport {
  id: number
  file_name: string
  file_type: string
  subject: string
  grade: string
  class_name: string
  status: string
  error_message: string
  created_at: string
  imported_count: number
  generated_count: number
}

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  uploaded: { label: '已上传', color: 'bg-info-soft text-info' },
  parsing: { label: '解析中', color: 'bg-warning-soft text-warning' },
  parsed: { label: '已解析', color: 'bg-success-soft text-success' },
  parse_failed: { label: '解析失败', color: 'bg-danger-soft text-danger' },
  generating: { label: '生成中', color: 'bg-warning-soft text-warning' },
  completed: { label: '已完成', color: 'bg-success-soft text-success' },
}

export default function ExamImportsPage() {
  const { data: imports = [], loading, setData: setImports } = useApi<ExamImport[]>('/api/exam-imports')
  const confirm = useConfirm()
  const [filterStatus, setFilterStatus] = useState('')
  const [filterSubject, setFilterSubject] = useState('')

  async function handleDelete(id: number, fileName: string) {
    if (!(await confirm({ message: `确定删除「${fileName}」及其所有关联数据？`, danger: true }))) return
    try {
      await apiSend(`/api/exam-imports/${id}`, 'DELETE')
      setImports(prev => (prev || []).filter(item => item.id !== id))
    } catch (err) {
      logger.error('删除失败:', err)
    }
  }

  const subjects = Array.from(new Set(imports.map(i => i.subject).filter(Boolean)))

  const filtered = imports.filter(item => {
    if (filterStatus && item.status !== filterStatus) return false
    if (filterSubject && item.subject !== filterSubject) return false
    return true
  })

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">试卷导入</h1>
        <a
          href="/exam-imports/new"
          className="px-4 py-2 bg-teacher text-white rounded-lg hover:bg-teacher-fg transition-colors"
        >
          + 新建导入
        </a>
      </div>

      {/* 筛选栏 */}
      <div className="flex gap-4 mb-6">
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          className="border rounded-lg px-3 py-2 text-sm"
        >
          <option value="">全部状态</option>
          {Object.entries(STATUS_MAP).map(([key, val]) => (
            <option key={key} value={key}>{val.label}</option>
          ))}
        </select>
        <select
          value={filterSubject}
          onChange={e => setFilterSubject(e.target.value)}
          className="border rounded-lg px-3 py-2 text-sm"
        >
          <option value="">全部科目</option>
          {subjects.map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="py-20 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-4 h-4 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-20 text-n-400">
          {imports.length === 0 ? '暂无试卷导入记录，点击右上角"新建导入"开始' : '没有匹配的记录'}
        </div>
      ) : (
        <div className="bg-white border rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-n-50 border-b">
                <th className="text-left px-4 py-3 font-medium text-n-600">文件名</th>
                <th className="text-left px-4 py-3 font-medium text-n-600">科目</th>
                <th className="text-left px-4 py-3 font-medium text-n-600">年级</th>
                <th className="text-left px-4 py-3 font-medium text-n-600">状态</th>
                <th className="text-center px-4 py-3 font-medium text-n-600">导入题数</th>
                <th className="text-center px-4 py-3 font-medium text-n-600">
                  <span title="AI 衍生的同类练习题数量（可选增强）。可在试卷详情页用 AI 衍生同类题。">AI 同类题</span>
                </th>
                <th className="text-left px-4 py-3 font-medium text-n-600">时间</th>
                <th className="text-center px-4 py-3 font-medium text-n-600">操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => {
                const statusInfo = STATUS_MAP[item.status] || { label: item.status, color: 'bg-n-100 text-n-800' }
                return (
                  <tr key={item.id} className="border-b last:border-0 hover:bg-n-50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs px-1.5 py-0.5 rounded bg-n-100 text-n-600 uppercase">
                          {item.file_type}
                        </span>
                        <a href={`/exam-imports/${item.id}`} className="text-teacher-fg hover:underline truncate max-w-xs">
                          {item.file_name}
                        </a>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-n-700">{item.subject || '-'}</td>
                    <td className="px-4 py-3 text-n-700">{item.grade || '-'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${statusInfo.color}`}>
                        {statusInfo.label}
                      </span>
                      {item.error_message && (
                        <div className="text-xs text-danger mt-1 truncate max-w-xs" title={item.error_message}>
                          {item.error_message}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center text-n-700">{item.imported_count}</td>
                    <td className="px-4 py-3 text-center text-n-700">
                      {item.generated_count > 0
                        ? item.generated_count
                        : <span className="text-n-400" title="可在试卷详情页用 AI 衍生同类题">—</span>}
                    </td>
                    <td className="px-4 py-3 text-n-500 text-xs">{item.created_at}</td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => handleDelete(item.id, item.file_name)}
                        className="text-danger hover:text-danger text-xs"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
