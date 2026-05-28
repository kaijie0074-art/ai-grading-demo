'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { Overview } from './_components/Overview'
import { ClassesList, ClassDetail, ClassAnalytics } from './_components/ClassViews'
import { StudentsList, StudentDetail } from './_components/StudentViews'
import { AnswerSheetStatsView } from './_components/AnswerSheetStats'
import { PracticeTaskMonitorView } from './_components/PracticeTaskMonitor'

/**
 * 数据看板：纯路由分发。各视图实现拆分在 _components/ 下（TD-5：原 1465 行单文件）。
 * 视图通过 ?view= 参数切换，nav() 负责拼 query string 后跳转。
 */
export default function DashboardPage() {
  const router = useRouter()
  const query = useSearchParams()
  const view = query.get('view') || 'overview'
  const classId = query.get('class_id')
  const studentName = query.get('student_name')

  const nav = (params: Record<string, string>) => {
    const qs = new URLSearchParams(params).toString()
    router.push(`/dashboard${qs ? '?' + qs : ''}`)
  }

  if (view === 'classes') return <ClassesList nav={nav} />
  if (view === 'class' && classId) return <ClassDetail classId={classId} nav={nav} />
  if (view === 'class_analytics' && classId) return <ClassAnalytics classId={classId} nav={nav} />
  if (view === 'students') return <StudentsList nav={nav} />
  if (view === 'student' && studentName) return <StudentDetail studentName={studentName} nav={nav} />
  if (view === 'answer_sheet_stats') {
    const sheetId = query.get('id')
    const backClassId = query.get('class_id')
    if (sheetId) return <AnswerSheetStatsView sheetId={sheetId} backClassId={backClassId} nav={nav} />
  }
  if (view === 'practice_task') {
    const taskId = query.get('id')
    const backClassId = query.get('class_id')
    if (taskId) return <PracticeTaskMonitorView taskId={taskId} backClassId={backClassId} nav={nav} />
  }
  return <Overview nav={nav} />
}
