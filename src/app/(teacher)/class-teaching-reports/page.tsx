'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ClassInfo {
  id: number
  name: string
  subject: string
}

interface TeachingReport {
  id: number
  class_id: number
  class_name: string
  subject: string
  report_scope: string
  start_date: string
  end_date: string
  status: string
  created_at: string
  reviewed_at: string
}

export default function ClassTeachingReportsPage() {
  const [filterClassId, setFilterClassId] = useState('')

  const params = new URLSearchParams()
  if (filterClassId) params.set('classId', filterClassId)
  const { data: reportsData, loading, error: loadError, refetch } = useApi<TeachingReport[]>(
    `/api/class-teaching-reports?${params.toString()}`,
  )
  const reports = Array.isArray(reportsData) ? reportsData : []

  const { data: classesData } = useApi<ClassInfo[]>('/api/classes')
  const classes = Array.isArray(classesData) ? classesData : []

  // Generate dialog
  const [showGenerate, setShowGenerate] = useState(false)
  const [genClassId, setGenClassId] = useState('')
  const [genStartDate, setGenStartDate] = useState('')
  const [genEndDate, setGenEndDate] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState('')

  const handleGenerate = async () => {
    if (!genClassId || !genStartDate || !genEndDate) {
      setGenerateError('请填写所有必填项')
      return
    }
    setGenerating(true)
    setGenerateError('')
    try {
      await apiSend('/api/class-teaching-reports/generate', 'POST', {
        classId: Number(genClassId),
        startDate: genStartDate,
        endDate: genEndDate,
      })
      setShowGenerate(false)
      setGenClassId('')
      setGenStartDate('')
      setGenEndDate('')
      refetch()
    } catch (err) {
      setGenerateError(errorMessage(err, '生成失败'))
    } finally {
      setGenerating(false)
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'draft': return 'bg-warning-soft text-warning'
      case 'reviewed': return 'bg-success-soft text-success'
      default: return 'bg-n-100 text-n-600'
    }
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-6xl mx-auto px-4">
        {/* Page header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-n-900">班级教学建议报告</h1>
            <p className="text-sm text-n-500 mt-1">基于班级学习数据，AI 生成教学建议</p>
          </div>
          <button
            onClick={() => setShowGenerate(true)}
            className="px-4 py-2 bg-teacher text-white text-sm font-medium rounded-md hover:bg-teacher-fg"
          >
            生成新报告
          </button>
        </div>

        {/* Generate dialog */}
        {showGenerate && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white rounded-lg shadow-xl p-6 w-full max-w-md">
              <h2 className="text-lg font-bold text-n-900 mb-4">生成教学建议报告</h2>
              {generateError && (
                <div className="bg-danger-soft border border-danger/30 rounded-md p-3 mb-4">
                  <p className="text-danger text-sm">{generateError}</p>
                </div>
              )}
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">班级</label>
                  <select
                    value={genClassId}
                    onChange={e => setGenClassId(e.target.value)}
                    className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
                  >
                    <option value="">请选择班级</option>
                    {classes.map(c => (
                      <option key={c.id} value={c.id}>{c.name} ({c.subject || '未设置学科'})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">开始日期</label>
                  <input
                    type="date"
                    value={genStartDate}
                    onChange={e => setGenStartDate(e.target.value)}
                    className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-n-700 mb-1">结束日期</label>
                  <input
                    type="date"
                    value={genEndDate}
                    onChange={e => setGenEndDate(e.target.value)}
                    className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-3 mt-6">
                <button
                  onClick={() => { setShowGenerate(false); setGenerateError('') }}
                  className="px-4 py-2 text-sm text-n-600 hover:text-n-800"
                >
                  取消
                </button>
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="px-4 py-2 bg-teacher text-white text-sm font-medium rounded-md hover:bg-teacher-fg disabled:bg-n-300 disabled:cursor-not-allowed inline-flex items-center gap-2"
                >
                  {generating ? (
                    <><Loader2 size={14} className="animate-spin" /> 生成中（约 1-2 分钟）...</>
                  ) : '生成报告'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Filter */}
        <div className="bg-white rounded-lg border border-n-200 p-4 mb-6">
          <div className="flex items-center gap-3">
            <label className="text-sm text-n-600">筛选班级:</label>
            <select
              value={filterClassId}
              onChange={e => setFilterClassId(e.target.value)}
              className="px-3 py-2 border border-n-300 rounded-md text-sm"
            >
              <option value="">全部班级</option>
              {classes.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Report list */}
        {loading ? (
          <div className="py-12 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        ) : loadError ? (
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4">
            <p className="text-danger">{loadError}</p>
          </div>
        ) : reports.length === 0 ? (
          <div className="bg-white rounded-lg border border-n-200 p-12 text-center">
            <p className="text-n-400 text-sm">暂无教学报告</p>
            <p className="text-n-400 text-xs mt-2">点击"生成新报告"按钮，AI 将根据班级学习数据生成教学建议</p>
          </div>
        ) : (
          <div className="space-y-4">
            {reports.map(report => (
              <Link key={report.id} href={`/class-teaching-reports/${report.id}`}>
                <div className="bg-white rounded-lg border border-n-200 p-5 hover:shadow-lg transition cursor-pointer">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${getStatusColor(report.status)}`}>
                          {report.status === 'draft' ? '草稿' : '已审核'}
                        </span>
                        {report.subject && (
                          <span className="text-xs px-2 py-0.5 bg-info-soft text-info rounded-full">
                            {report.subject}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-medium text-n-900">{report.class_name} - 教学建议报告</h3>
                      <p className="text-sm text-n-500 mt-1">
                        分析周期: {report.start_date} 至 {report.end_date}
                      </p>
                    </div>
                    <div className="text-right text-xs text-n-400">
                      <p>创建: {report.created_at?.slice(0, 10)}</p>
                      {report.reviewed_at && <p>审核: {report.reviewed_at?.slice(0, 10)}</p>}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
