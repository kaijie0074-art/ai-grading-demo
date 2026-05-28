'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'

interface FollowUpTask {
  id: number
  task_type: string
  title: string
  description: string
  student_id: number
  student_name: string
  class_id: number
  class_name: string
  homework_id: number
  knowledge_point: string
  error_reason: string
  priority: string
  status: string
  suggested_action: string
  created_at: string
  completed_at: string
  completed_note: string
}

interface Counts {
  total: number
  pending: number
  processing: number
  done: number
  ignored: number
  high_pending: number
  medium_pending: number
  low_pending: number
}

const TASK_TYPE_LABELS: Record<string, string> = {
  missing_homework: '缺交作业',
  low_score: '成绩偏低',
  repeated_knowledge_error: '反复知识错误',
  repeated_error_reason: '高频错因',
  practice_incomplete: '练习未完成',
  review_task_pending: '复习任务未完成',
  report_pending_review: '周报待审核',
}

const STATUS_LABELS: Record<string, string> = {
  pending: '待处理',
  processing: '处理中',
  done: '已完成',
  ignored: '已忽略',
}

const PRIORITY_LABELS: Record<string, string> = {
  high: '高',
  medium: '中',
  low: '低',
}

export default function FollowUpTasksPage() {
  const toast = useToast()
  const [generatingTasks, setGeneratingTasks] = useState(false)
  const [generateMessage, setGenerateMessage] = useState('')

  // Filters
  const [filterStatus, setFilterStatus] = useState('')
  const [filterPriority, setFilterPriority] = useState('')
  const [filterTaskType, setFilterTaskType] = useState('')
  const [filterStudentName, setFilterStudentName] = useState('')

  // Update dialog
  const [updatingTask, setUpdatingTask] = useState<number | null>(null)
  const [updateNote, setUpdateNote] = useState('')

  const params = new URLSearchParams()
  if (filterStatus) params.set('status', filterStatus)
  if (filterPriority) params.set('priority', filterPriority)
  if (filterTaskType) params.set('taskType', filterTaskType)
  if (filterStudentName) params.set('studentName', filterStudentName)
  const { data, loading, error, refetch } = useApi<{ tasks: FollowUpTask[]; counts: Counts | null }>(
    `/api/follow-up-tasks?${params.toString()}`,
  )
  const tasks = data?.tasks || []
  const counts = data?.counts || null

  const handleGenerateTasks = async () => {
    setGeneratingTasks(true)
    setGenerateMessage('')
    try {
      const result = await apiSend<{ message: string }>('/api/follow-up-tasks/generate', 'POST')
      setGenerateMessage(result.message)
      refetch()
    } catch (err) {
      setGenerateMessage(errorMessage(err, '生成失败'))
    } finally {
      setGeneratingTasks(false)
    }
  }

  const handleUpdateStatus = async (taskId: number, newStatus: string) => {
    try {
      await apiSend(`/api/follow-up-tasks/${taskId}`, 'PUT', { status: newStatus, completedNote: updateNote || undefined })
      setUpdatingTask(null)
      setUpdateNote('')
      refetch()
    } catch (err) {
      toast(errorMessage(err, '更新失败'), 'error')
    }
  }

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return 'bg-danger-soft text-danger border-danger/30'
      case 'medium': return 'bg-warning-soft text-warning border-warning/30'
      default: return 'bg-n-100 text-n-600 border-n-200'
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending': return 'bg-warning-soft text-warning'
      case 'processing': return 'bg-info-soft text-info'
      case 'done': return 'bg-success-soft text-success'
      case 'ignored': return 'bg-n-100 text-n-500'
      default: return 'bg-n-100 text-n-500'
    }
  }

  const getTaskTypeColor = (type: string) => {
    switch (type) {
      case 'missing_homework': return 'bg-danger-soft text-danger'
      case 'low_score': return 'bg-warning-soft text-warning'
      case 'repeated_knowledge_error': return 'bg-ai-soft text-ai-fg'
      case 'repeated_error_reason': return 'bg-ai-soft text-ai-fg'
      case 'practice_incomplete': return 'bg-warning-soft text-warning'
      case 'review_task_pending': return 'bg-info-soft text-info'
      case 'report_pending_review': return 'bg-parent-soft text-parent-fg'
      default: return 'bg-n-50 text-n-700'
    }
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-6xl mx-auto px-4">
        {/* Page header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-n-900">课后跟进任务</h1>
            <p className="text-sm text-n-500 mt-1">基于学习数据自动生成的跟进任务</p>
          </div>
          <button
            onClick={handleGenerateTasks}
            disabled={generatingTasks}
            className="px-4 py-2 bg-teacher text-white text-sm font-medium rounded-md hover:bg-teacher-fg disabled:bg-n-300 disabled:cursor-not-allowed"
          >
            {generatingTasks ? '生成中...' : '生成跟进任务'}
          </button>
        </div>

        {generateMessage && (
          <div className="bg-success-soft border border-success/30 rounded-md p-3 mb-4">
            <p className="text-success text-sm">{generateMessage}</p>
          </div>
        )}

        {/* Summary cards */}
        {counts && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
            <div className="bg-white rounded-lg border border-n-200 p-4 text-center">
              <p className="text-2xl font-bold text-teacher-fg">{counts.pending}</p>
              <p className="text-xs text-n-500 mt-1">待处理</p>
            </div>
            <div className="bg-white rounded-lg border border-n-200 p-4 text-center">
              <p className="text-2xl font-bold text-danger">{counts.high_pending}</p>
              <p className="text-xs text-n-500 mt-1">高优先待处理</p>
            </div>
            <div className="bg-white rounded-lg border border-n-200 p-4 text-center">
              <p className="text-2xl font-bold text-success">{counts.done}</p>
              <p className="text-xs text-n-500 mt-1">已完成</p>
            </div>
            <div className="bg-white rounded-lg border border-n-200 p-4 text-center">
              <p className="text-2xl font-bold text-n-600">{counts.total}</p>
              <p className="text-xs text-n-500 mt-1">全部任务</p>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white rounded-lg border border-n-200 p-4 mb-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-n-500 mb-1">状态</label>
              <select
                value={filterStatus}
                onChange={e => setFilterStatus(e.target.value)}
                className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
              >
                <option value="">全部</option>
                <option value="pending">待处理</option>
                <option value="processing">处理中</option>
                <option value="done">已完成</option>
                <option value="ignored">已忽略</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-n-500 mb-1">优先级</label>
              <select
                value={filterPriority}
                onChange={e => setFilterPriority(e.target.value)}
                className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
              >
                <option value="">全部</option>
                <option value="high">高</option>
                <option value="medium">中</option>
                <option value="low">低</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-n-500 mb-1">类型</label>
              <select
                value={filterTaskType}
                onChange={e => setFilterTaskType(e.target.value)}
                className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
              >
                <option value="">全部</option>
                {Object.entries(TASK_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-n-500 mb-1">学生姓名</label>
              <input
                type="text"
                value={filterStudentName}
                onChange={e => setFilterStudentName(e.target.value)}
                placeholder="搜索学生姓名..."
                className="w-full px-3 py-2 border border-n-300 rounded-md text-sm"
              />
            </div>
          </div>
        </div>

        {/* Task list */}
        {loading ? (
          <div className="py-12 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        ) : error ? (
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4">
            <p className="text-danger">{error}</p>
          </div>
        ) : tasks.length === 0 ? (
          <div className="bg-white rounded-lg border border-n-200 p-12 text-center">
            <p className="text-n-400 text-sm">暂无跟进任务</p>
            <p className="text-n-400 text-xs mt-2">点击"生成跟进任务"按钮，系统将根据学习数据自动生成</p>
          </div>
        ) : (
          <div className="space-y-3">
            {tasks.map(task => (
              <div key={task.id} className="bg-white rounded-lg border border-n-200 p-5">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <span className={`text-xs px-2 py-0.5 rounded-full font-medium border ${getPriorityColor(task.priority)}`}>
                        {PRIORITY_LABELS[task.priority] || task.priority}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${getTaskTypeColor(task.task_type)}`}>
                        {TASK_TYPE_LABELS[task.task_type] || task.task_type}
                      </span>
                      <span className={`text-xs px-2 py-0.5 rounded-full ${getStatusColor(task.status)}`}>
                        {STATUS_LABELS[task.status] || task.status}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-n-800">{task.title}</p>
                    {task.description && (
                      <p className="text-xs text-n-600 mt-1">{task.description}</p>
                    )}
                    <div className="flex items-center gap-3 mt-2 text-xs text-n-500">
                      {task.student_name && <span>学生: {task.student_name}</span>}
                      {task.class_name && <span>班级: {task.class_name}</span>}
                      <span>创建: {task.created_at?.slice(0, 10)}</span>
                    </div>
                    {task.suggested_action && (
                      <p className="text-xs text-teacher-fg mt-2">建议: {task.suggested_action}</p>
                    )}
                    {task.completed_note && (
                      <p className="text-xs text-success mt-1">完成备注: {task.completed_note}</p>
                    )}
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2 ml-4">
                    {updatingTask === task.id ? (
                      <div className="flex flex-col items-end gap-2">
                        <textarea
                          value={updateNote}
                          onChange={e => setUpdateNote(e.target.value)}
                          placeholder="完成备注（可选）..."
                          className="px-2 py-1 border border-n-300 rounded text-xs w-48 resize-none"
                          rows={2}
                        />
                        <div className="flex gap-1">
                          {task.status === 'pending' && (
                            <button
                              onClick={() => handleUpdateStatus(task.id, 'processing')}
                              className="px-2 py-1 text-xs bg-teacher text-white rounded hover:bg-teacher-fg"
                            >
                              处理
                            </button>
                          )}
                          <button
                            onClick={() => handleUpdateStatus(task.id, 'done')}
                            className="px-2 py-1 text-xs bg-success text-white rounded hover:opacity-90"
                          >
                            完成
                          </button>
                          <button
                            onClick={() => handleUpdateStatus(task.id, 'ignored')}
                            className="px-2 py-1 text-xs bg-n-500 text-white rounded hover:opacity-90"
                          >
                            忽略
                          </button>
                          <button
                            onClick={() => { setUpdatingTask(null); setUpdateNote('') }}
                            className="px-2 py-1 text-xs text-n-600 hover:text-n-800"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {(task.status === 'pending' || task.status === 'processing') && (
                          <button
                            onClick={() => setUpdatingTask(task.id)}
                            className="px-3 py-1 text-xs text-teacher-fg border border-teacher/40 rounded hover:bg-info-soft"
                          >
                            处理
                          </button>
                        )}
                        {task.status === 'ignored' && (
                          <button
                            onClick={() => handleUpdateStatus(task.id, 'pending')}
                            className="px-3 py-1 text-xs text-warning border border-warning/40 rounded hover:bg-warning-soft"
                          >
                            恢复
                          </button>
                        )}
                        {task.student_id && (
                          <Link
                            href={`/students/${task.student_id}/profile`}
                            className="px-3 py-1 text-xs text-n-600 border border-n-300 rounded hover:bg-n-50"
                          >
                            学生详情
                          </Link>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
