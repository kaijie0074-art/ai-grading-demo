'use client'

import { useState } from 'react'
import { Loader2, CheckCheck, Send } from 'lucide-react'
import { StatusChip, useConfirm, useToast } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'

interface ParentReport {
  id: number
  student_name: string
  record_ids: number[]
  period: string
  ai_draft: string
  final_content: string
  status: string
  created_at: string
  updated_at: string
  report_type: string
  // Feature ③: 家长反馈通道
  parent_viewed_at?: string | null
  parent_feedback?: string | null
  teacher_reply?: string | null
}

interface ClassItem {
  id: number
  name: string
}

export default function ParentReportsPage() {
  const confirm = useConfirm()
  const toast = useToast()
  const { data: reportsData, loading, refetch } = useApi<ParentReport[]>('/api/parent-reports')
  const reports = reportsData || []
  const [filterName, setFilterName] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [error, setError] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [batchRunning, setBatchRunning] = useState(false)

  // 周期周报
  const { data: classesData } = useApi<ClassItem[]>('/api/classes')
  const classes = Array.isArray(classesData) ? classesData : []
  const [weeklyClassId, setWeeklyClassId] = useState('')
  const [weeklyStartDate, setWeeklyStartDate] = useState('')
  const [weeklyEndDate, setWeeklyEndDate] = useState('')
  const [weeklyGenerating, setWeeklyGenerating] = useState(false)
  const [weeklyResult, setWeeklyResult] = useState('')
  const [showWeeklyForm, setShowWeeklyForm] = useState(false)

  const handleDelete = async (id: number) => {
    if (!(await confirm({ message: '确定要删除这份报告吗？', danger: true }))) return
    try {
      await apiSend(`/api/parent-reports/${id}`, 'DELETE')
      setSelectedIds(prev => { const n = new Set(prev); n.delete(id); return n })
      refetch()
    } catch (err) {
      setError(errorMessage(err, '删除失败，请稍后重试'))
    }
  }

  const handleWeeklyGenerate = async () => {
    if (!weeklyClassId || !weeklyStartDate || !weeklyEndDate) {
      setError('请填写班级和日期范围')
      return
    }
    setWeeklyGenerating(true)
    setWeeklyResult('')
    setError('')
    try {
      const data = await apiSend<{ message: string }>('/api/parent-reports/weekly', 'POST', {
        class_id: parseInt(weeklyClassId),
        start_date: weeklyStartDate,
        end_date: weeklyEndDate,
      })
      setWeeklyResult(data.message)
      setShowWeeklyForm(false)
      refetch()
    } catch (err) {
      setError(errorMessage(err, '生成失败'))
    } finally {
      setWeeklyGenerating(false)
    }
  }

  const filteredReports = reports.filter(r => {
    if (filterName && !r.student_name.includes(filterName)) return false
    if (filterStatus && r.status !== filterStatus) return false
    return true
  })

  const uniqueNames = Array.from(new Set(reports.map(r => r.student_name))).filter(Boolean)
  const draftCount = reports.filter(r => r.status === 'draft').length

  const toggleSelect = (id: number) => {
    setSelectedIds(prev => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id); else n.add(id)
      return n
    })
  }

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredReports.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredReports.map(r => r.id)))
    }
  }

  const handleBatchPrint = () => {
    if (selectedIds.size === 0) {
      setError('请先选择要打印的周报')
      return
    }
    const ids = Array.from(selectedIds).join(',')
    window.open(`/parent-reports/batch-print?ids=${ids}`, '_blank')
  }

  // item 8: 批量审核 / 批量发送
  const selectedReports = reports.filter(r => selectedIds.has(r.id))
  const selectedDraftCount = selectedReports.filter(r => r.status === 'draft').length
  const selectedSendableCount = selectedReports.filter(r => r.status !== 'sent').length

  const runBatch = async (action: 'finalize' | 'send', ids: number[]) => {
    setBatchRunning(true)
    setError('')
    try {
      const res = await apiSend<{ message: string }>('/api/parent-reports/batch', 'POST', { action, ids })
      toast(res.message, 'success')
      setSelectedIds(new Set())
      refetch()
    } catch (err) {
      toast(errorMessage(err, '操作失败'), 'error')
    } finally {
      setBatchRunning(false)
    }
  }

  const handleBatchFinalize = () => {
    const ids = selectedReports.filter(r => r.status === 'draft').map(r => r.id)
    if (ids.length === 0) {
      setError('选中的报告里没有待审核的')
      return
    }
    runBatch('finalize', ids)
  }

  const handleBatchSend = async () => {
    const ids = selectedReports.filter(r => r.status !== 'sent').map(r => r.id)
    if (ids.length === 0) {
      setError('选中的报告都已发送')
      return
    }
    if (!(await confirm({ message: `确定向 ${ids.length} 位家长发送周报邮件？`, confirmText: '发送' }))) return
    runBatch('send', ids)
  }

  const typeLabel = (t: string) => t === 'weekly_report' ? '周期周报' : '单次周报'

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* 标题 */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-n-900 mb-2">家长周报管理</h1>
          <p className="text-n-600">查看和管理 AI 生成的家长周报</p>
          <div className="mt-3">
            <a href="/parent-reports" className="text-teacher-fg hover:text-info text-sm font-medium">← 返回周报列表</a>
          </div>
        </div>

        {/* 错误提示 */}
        {error && (
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4 mb-6">
            <p className="text-danger">{error}</p>
            <button onClick={() => setError('')} className="text-danger hover:text-danger text-sm mt-1">关闭</button>
          </div>
        )}

        {/* 周期周报结果 */}
        {weeklyResult && (
          <div className="bg-success-soft border border-success/30 rounded-md p-4 mb-6">
            <p className="text-success">{weeklyResult}</p>
            <button onClick={() => setWeeklyResult('')} className="text-success hover:text-success text-sm mt-1">关闭</button>
          </div>
        )}

        {/* 生成周期周报 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-n-900">生成周期周报</h2>
            <button onClick={() => setShowWeeklyForm(!showWeeklyForm)}
              className="text-sm text-teacher-fg hover:text-info">
              {showWeeklyForm ? '收起' : '展开'}
            </button>
          </div>
          {showWeeklyForm && (
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">班级</label>
                <select value={weeklyClassId} onChange={e => setWeeklyClassId(e.target.value)}
                  className="w-full px-3 py-2 border border-n-300 rounded-md text-sm">
                  <option value="">选择班级</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">开始日期</label>
                <input type="date" value={weeklyStartDate} onChange={e => setWeeklyStartDate(e.target.value)}
                  className="w-full px-3 py-2 border border-n-300 rounded-md text-sm" />
              </div>
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">结束日期</label>
                <input type="date" value={weeklyEndDate} onChange={e => setWeeklyEndDate(e.target.value)}
                  className="w-full px-3 py-2 border border-n-300 rounded-md text-sm" />
              </div>
              <div className="flex items-end">
                <button onClick={handleWeeklyGenerate} disabled={weeklyGenerating}
                  className="w-full px-4 py-2 bg-ai text-white rounded-md hover:opacity-90 disabled:bg-n-300 text-sm font-medium inline-flex items-center justify-center gap-2">
                  {weeklyGenerating ? (
                    <><Loader2 size={14} className="animate-spin" /> 生成中（每个学生约 30 秒）...</>
                  ) : '生成周期周报'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 筛选 + 批量操作 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <label className="text-sm font-medium text-n-700">筛选：</label>
              <select value={filterName} onChange={(e) => setFilterName(e.target.value)}
                className="px-3 py-2 border border-n-300 rounded-md text-sm">
                <option value="">全部学生</option>
                {uniqueNames.map(name => (<option key={name} value={name}>{name}</option>))}
              </select>
              <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 border border-n-300 rounded-md text-sm">
                <option value="">全部状态</option>
                <option value="draft">待审核{draftCount ? `（${draftCount}）` : ''}</option>
                <option value="finalized">已审核</option>
                <option value="sent">已发送</option>
              </select>
              {(filterName || filterStatus) && (
                <button onClick={() => { setFilterName(''); setFilterStatus('') }}
                  className="text-sm text-n-500 hover:text-n-700">清除筛选</button>
              )}
            </div>
            <button onClick={handleBatchPrint}
              className="px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm font-medium">
              批量打印 / 导出 PDF
            </button>
          </div>

          {/* item 8: 批量审核 / 批量发送 */}
          <div className="flex items-center gap-2.5 flex-wrap border-t border-n-100 pt-3">
            <span className="text-sm text-n-600">
              {selectedIds.size > 0 ? `已选 ${selectedIds.size} 份` : '勾选下方报告后可批量处理'}
            </span>
            <button
              onClick={handleBatchFinalize}
              disabled={selectedDraftCount === 0 || batchRunning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border border-success/40 text-success hover:bg-success-soft disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckCheck size={14} /> 批量审核通过{selectedDraftCount > 0 ? `（${selectedDraftCount}）` : ''}
            </button>
            <button
              onClick={handleBatchSend}
              disabled={selectedSendableCount === 0 || batchRunning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium bg-teacher text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send size={14} /> 批量发送{selectedSendableCount > 0 ? `（${selectedSendableCount}）` : ''}
            </button>
            {batchRunning && <Loader2 size={15} className="animate-spin text-teacher" />}
          </div>
        </div>

        {/* 报告列表 */}
        <div className="bg-white rounded-lg border border-n-200 p-6">
          {loading ? (
            <div className="py-8 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
          ) : filteredReports.length === 0 ? (
            <p className="text-n-500 text-center py-4">
              {filterName ? '没有找到该学生的报告' : '暂无报告'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-n-50">
                    <th className="px-4 py-3 text-center w-10">
                      <input type="checkbox"
                        checked={selectedIds.size === filteredReports.length && filteredReports.length > 0}
                        onChange={toggleSelectAll}
                        className="rounded" />
                    </th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">学生姓名</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">报告周期</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">类型</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">状态</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">创建时间</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReports.map((report) => (
                    <tr key={report.id} className="border-t hover:bg-n-50">
                      <td className="px-4 py-3 text-center">
                        <input type="checkbox"
                          checked={selectedIds.has(report.id)}
                          onChange={() => toggleSelect(report.id)}
                          className="rounded" />
                      </td>
                      <td className="px-4 py-3 text-sm font-medium text-n-900">{report.student_name}</td>
                      <td className="px-4 py-3 text-sm text-n-800">{report.period}</td>
                      <td className="px-4 py-3 text-center">
                        <span className={`px-2 py-0.5 rounded-full text-xs ${report.report_type === 'weekly_report' ? 'bg-ai-soft text-ai-fg' : 'bg-n-100 text-n-700'}`}>
                          {typeLabel(report.report_type)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex flex-wrap items-center justify-center gap-1">
                          {report.status === 'sent' ? (
                            <span className="px-2 py-1 bg-info-soft text-info rounded-full text-xs">已发送</span>
                          ) : report.status === 'finalized' ? (
                            <span className="px-2 py-1 bg-success-soft text-success rounded-full text-xs">已审核</span>
                          ) : (
                            <span className="px-2 py-1 bg-warning-soft text-warning rounded-full text-xs">待审核</span>
                          )}
                          {/* Feature ③: 家长反馈相关 chip */}
                          {report.parent_viewed_at ? <StatusChip status="家长已看" variant="info" /> : null}
                          {report.teacher_reply ? (
                            <StatusChip status="已回复" variant="success" />
                          ) : report.parent_feedback ? (
                            <StatusChip status="待回复" variant="warning" />
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-sm text-n-600">
                        {new Date(report.created_at).toLocaleString('zh-CN')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <a href={`/parent-reports/${report.id}`}
                          className="text-teacher-fg hover:text-info text-sm font-medium mr-3">查看详情</a>
                        <button onClick={() => handleDelete(report.id)}
                          className="text-danger hover:text-danger text-sm font-medium">删除</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
