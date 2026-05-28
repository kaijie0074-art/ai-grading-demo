import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import type { PracticeTaskItem } from '@/lib/practice-task'
import { getStudentSession } from '@/lib/student-session'

/**
 * 学生待做 / 已做的专项练习任务列表。
 * security: 身份只信 student_session（旧版按 class_id + student_name 来自 query，可任意伪造）。
 */
export async function GET(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const rows = db.prepare(`
    SELECT
      t.id AS task_id, t.title, t.knowledge_points, t.items_json, t.deadline, t.created_at, t.updated_at, t.status AS task_status,
      p.id AS progress_id, p.current_index, p.correct_count, p.attempt_count,
      p.completed_at, p.finaltest_score, p.finaltest_passed, p.status AS progress_status, p.started_at
    FROM practice_task_progress p
    JOIN practice_tasks t ON t.id = p.task_id
    WHERE p.student_id = ?
    ORDER BY t.updated_at DESC
  `).all(session.student_id) as Array<{
    task_id: number; title: string; knowledge_points: string; items_json: string;
    deadline: string | null; created_at: string; updated_at: string; task_status: string;
    progress_id: number; current_index: number; correct_count: number; attempt_count: number;
    completed_at: string | null; finaltest_score: number | null; finaltest_passed: number;
    progress_status: string; started_at: string;
  }>

  const list = rows.map(r => {
    let kps: string[] = []
    try { kps = JSON.parse(r.knowledge_points) } catch { /* ignore */ }
    let itemCount = 0
    try { itemCount = (JSON.parse(r.items_json) as PracticeTaskItem[]).length } catch { /* ignore */ }
    return {
      task_id: r.task_id,
      title: r.title,
      knowledge_points: kps,
      total_items: itemCount,
      current_index: r.current_index,
      correct_count: r.correct_count,
      attempt_count: r.attempt_count,
      progress_status: r.progress_status,
      finaltest_score: r.finaltest_score,
      finaltest_passed: !!r.finaltest_passed,
      task_status: r.task_status,
      deadline: r.deadline,
      created_at: r.created_at,
      started_at: r.started_at,
      completed_at: r.completed_at,
    }
  })
  return NextResponse.json(list)
}
