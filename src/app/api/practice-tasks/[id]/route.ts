import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import type { PracticeTaskItem } from '@/lib/practice-task'

interface DBRow {
  id: number
  title: string
  class_id: number | null
  class_name: string
  source_type: string
  source_id: number | null
  knowledge_points: string
  items_json: string
  finaltest_items_json: string | null
  deadline: string | null
  pass_threshold: number
  status: string
  owner_teacher_id: number | null
  created_at: string
  updated_at: string
}

interface ProgressRow {
  id: number
  task_id: number
  student_id: number | null
  student_name: string
  class_id: number
  current_index: number
  correct_count: number
  attempt_count: number
  completed_at: string | null
  finaltest_score: number | null
  finaltest_passed: number
  status: string
  started_at: string
  updated_at: string
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT * FROM practice_tasks WHERE id = ?`).get(params.id) as DBRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '任务不存在' }, { status: 404 })
  }

  let items: PracticeTaskItem[] = []
  try { items = JSON.parse(row.items_json) } catch { /* ignore */ }
  let kps: string[] = []
  try { kps = JSON.parse(row.knowledge_points) } catch { /* ignore */ }
  let finaltest_items: PracticeTaskItem[] = []
  if (row.finaltest_items_json) {
    try { finaltest_items = JSON.parse(row.finaltest_items_json) } catch { /* ignore */ }
  }

  // 学生进度
  const progresses = db.prepare(`
    SELECT * FROM practice_task_progress WHERE task_id = ? ORDER BY student_name
  `).all(row.id) as ProgressRow[]

  return NextResponse.json({
    id: row.id,
    title: row.title,
    class_id: row.class_id,
    class_name: row.class_name,
    source_type: row.source_type,
    source_id: row.source_id,
    knowledge_points: kps,
    items,
    finaltest_items,
    deadline: row.deadline,
    pass_threshold: row.pass_threshold,
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
    progresses,
  })
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT owner_teacher_id FROM practice_tasks WHERE id = ?`).get(params.id) as { owner_teacher_id: number | null } | undefined
  if (!row || !isOwnedBy(row, scope)) {
    return NextResponse.json({ error: '任务不存在' }, { status: 404 })
  }
  db.prepare(`DELETE FROM practice_tasks WHERE id = ?`).run(params.id)
  return NextResponse.json({ ok: true })
}
