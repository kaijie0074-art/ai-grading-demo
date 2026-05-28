import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'

interface ListRow {
  id: number
  title: string
  class_id: number | null
  class_name: string
  source_type: string
  source_id: number | null
  knowledge_points: string
  items_json: string
  deadline: string | null
  status: string
  created_at: string
  updated_at: string
}

export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const url = new URL(req.url)
  const classFilter = url.searchParams.get('class_id')
  const classId = classFilter ? parseInt(classFilter) : null

  const where: string[] = []
  const params: unknown[] = []
  if (!scope.isAdmin) {
    where.push('owner_teacher_id = ?')
    params.push(scope.teacherId)
  }
  if (classId) {
    where.push('class_id = ?')
    params.push(classId)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

  const rows = db.prepare(`
    SELECT id, title, class_id, class_name, source_type, source_id, knowledge_points, items_json, deadline, status, created_at, updated_at
    FROM practice_tasks
    ${whereSql}
    ORDER BY updated_at DESC
  `).all(...params) as ListRow[]

  // 汇总每个任务的学生进度
  const out = rows.map(r => {
    let kps: string[] = []
    try { kps = JSON.parse(r.knowledge_points) } catch { /* ignore */ }
    let itemCount = 0
    try { itemCount = (JSON.parse(r.items_json) as unknown[]).length } catch { /* ignore */ }
    const progress = db.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END) AS passed,
        SUM(CASE WHEN status = 'failed_final' THEN 1 ELSE 0 END) AS failed_final,
        SUM(CASE WHEN status = 'done_practice' THEN 1 ELSE 0 END) AS done_practice
      FROM practice_task_progress WHERE task_id = ?
    `).get(r.id) as { total: number; passed: number; failed_final: number; done_practice: number }
    return {
      id: r.id,
      title: r.title,
      class_id: r.class_id,
      class_name: r.class_name,
      source_type: r.source_type,
      source_id: r.source_id,
      knowledge_points: kps,
      item_count: itemCount,
      deadline: r.deadline,
      status: r.status,
      total_students: progress.total,
      passed_students: progress.passed,
      done_practice_students: progress.done_practice,
      failed_final_students: progress.failed_final,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }
  })
  return NextResponse.json(out)
}
