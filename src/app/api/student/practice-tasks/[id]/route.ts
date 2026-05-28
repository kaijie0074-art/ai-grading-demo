import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import type { PracticeTaskItem } from '@/lib/practice-task'
import { getStudentSession } from '@/lib/student-session'

interface TaskRow {
  id: number
  title: string
  knowledge_points: string
  items_json: string
  deadline: string | null
  status: string
  pass_threshold: number
}
interface ProgressRow {
  id: number
  current_index: number
  correct_count: number
  attempt_count: number
  status: string
  completed_at: string | null
  finaltest_score: number | null
}
interface AttemptRow {
  id: number
  item_index: number
  is_correct: number | null
  student_answer: string | null
  ai_explanation: string | null
  created_at: string
}

/**
 * 学生侧拿任务详情（不含正确答案）+ 自己的进度 + 历史答题记录
 * security: 身份只信 student_session（旧版 class_id / student_name 来自 query 可任意读他人进度）。
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const task = db.prepare(`SELECT id, title, knowledge_points, items_json, deadline, status, pass_threshold FROM practice_tasks WHERE id = ?`).get(params.id) as TaskRow | undefined
  if (!task) return NextResponse.json({ error: '任务不存在' }, { status: 404 })

  const progress = db.prepare(`
    SELECT id, current_index, correct_count, attempt_count, status, completed_at, finaltest_score
    FROM practice_task_progress
    WHERE task_id = ? AND student_id = ?
  `).get(task.id, session.student_id) as ProgressRow | undefined
  if (!progress) return NextResponse.json({ error: '你不在这次练习的派发名单里' }, { status: 403 })

  let items: PracticeTaskItem[] = []
  try { items = JSON.parse(task.items_json) } catch { /* ignore */ }
  // 学生只能看题面，不返回 standard_answer
  const safeItems = items.map(it => ({
    question_id: it.question_id,
    knowledge_point: it.knowledge_point,
    question_text: it.question_text,
    difficulty: it.difficulty,
    question_type: it.question_type,
    options: it.options,
  }))
  let kps: string[] = []
  try { kps = JSON.parse(task.knowledge_points) } catch { /* ignore */ }

  // 学生历史答题
  const attempts = db.prepare(`
    SELECT id, item_index, is_correct, student_answer, ai_explanation, created_at
    FROM practice_task_attempts
    WHERE progress_id = ?
    ORDER BY created_at ASC
  `).all(progress.id) as AttemptRow[]

  return NextResponse.json({
    task: {
      id: task.id,
      title: task.title,
      knowledge_points: kps,
      deadline: task.deadline,
      status: task.status,
      pass_threshold: task.pass_threshold,
    },
    items: safeItems,
    progress: {
      current_index: progress.current_index,
      correct_count: progress.correct_count,
      attempt_count: progress.attempt_count,
      status: progress.status,
      completed_at: progress.completed_at,
      finaltest_score: progress.finaltest_score,
    },
    attempts,
  })
}
