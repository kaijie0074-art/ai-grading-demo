import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const url = new URL(req.url)
  const studentName = url.searchParams.get('student_name')
  if (!studentName) return NextResponse.json({ error: '缺少 student_name' }, { status: 400 })

  const task = db.prepare(`SELECT owner_teacher_id FROM practice_tasks WHERE id = ?`).get(params.id) as { owner_teacher_id: number | null } | undefined
  if (!task || !isOwnedBy(task, scope)) {
    return NextResponse.json({ error: '任务不存在' }, { status: 404 })
  }

  const progress = db.prepare(`
    SELECT id FROM practice_task_progress WHERE task_id = ? AND student_name = ?
  `).get(params.id, studentName) as { id: number } | undefined
  if (!progress) return NextResponse.json({ attempts: [] })

  const attempts = db.prepare(`
    SELECT item_index, is_correct, student_answer, ai_explanation, created_at
    FROM practice_task_attempts
    WHERE progress_id = ?
    ORDER BY created_at ASC
  `).all(progress.id)
  return NextResponse.json({ attempts })
}
