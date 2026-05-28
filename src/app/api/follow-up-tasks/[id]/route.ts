import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 获取单个跟进任务详情
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const task = db.prepare('SELECT * FROM follow_up_tasks WHERE id = ?').get(Number(params.id)) as Record<string, unknown> | undefined
    if (!task || !isOwnedBy(task as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '未找到该任务' }, { status: 404 })
    }
    return NextResponse.json(task)
  } catch (error: unknown) {
    return apiError(error, '获取跟进任务详情失败', '获取失败')
  }
}

// PUT: 更新跟进任务状态
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { status, completedNote } = body as { status: string; completedNote?: string }

    if (!status) {
      return NextResponse.json({ error: '缺少状态参数' }, { status: 400 })
    }

    const taskId = Number(params.id)
    const existing = db.prepare('SELECT * FROM follow_up_tasks WHERE id = ?').get(taskId) as { status: string; owner_teacher_id?: number | null } | undefined
    if (!existing || !isOwnedBy(existing, scope)) {
      return NextResponse.json({ error: '未找到该任务' }, { status: 404 })
    }

    // Validate status transitions
    const validTransitions: Record<string, string[]> = {
      pending: ['processing', 'done', 'ignored'],
      processing: ['done', 'ignored'],
      done: [],
      ignored: ['pending'],
    }

    if (!validTransitions[existing.status]?.includes(status)) {
      return NextResponse.json({ error: `不允许从 ${existing.status} 转换为 ${status}` }, { status: 400 })
    }

    db.prepare(`
      UPDATE follow_up_tasks SET
        status = ?,
        completed_note = ?,
        completed_at = CASE WHEN ? = 1 THEN datetime('now', 'localtime') ELSE completed_at END,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(status, completedNote || null, (status === 'done' || status === 'ignored') ? 1 : 0, taskId)

    const updated = db.prepare('SELECT * FROM follow_up_tasks WHERE id = ?').get(taskId)
    return NextResponse.json(updated)
  } catch (error: unknown) {
    return apiError(error, '更新跟进任务失败', '更新失败')
  }
}
