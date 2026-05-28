import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { sanitizeItem, type LessonPrepItem } from '@/lib/lesson-prep'

interface DBRow {
  id: number
  paper_name: string
  subject: string
  grade: string
  material_type: string
  lesson_summary: string
  items_json: string
  answer_key_json: string | null
  teacher_notes: string
  class_id: number | null
  class_name: string
  owner_teacher_id: number | null
  created_at: string
  updated_at: string
}

function rowToDetail(row: DBRow) {
  let items: LessonPrepItem[] = []
  try { items = JSON.parse(row.items_json) } catch { /* ignore */ }
  let answer_key: Record<string, string> | null = null
  if (row.answer_key_json) {
    try { answer_key = JSON.parse(row.answer_key_json) } catch { /* ignore */ }
  }
  return {
    id: row.id,
    paper_name: row.paper_name,
    subject: row.subject,
    grade: row.grade,
    material_type: row.material_type,
    lesson_summary: row.lesson_summary,
    items,
    answer_key,
    teacher_notes: row.teacher_notes,
    class_id: row.class_id,
    class_name: row.class_name,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT * FROM lesson_preps WHERE id = ?`).get(params.id) as DBRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '备课不存在' }, { status: 404 })
  }
  return NextResponse.json(rowToDetail(row))
}

/**
 * PATCH 字段：
 *   - teacher_notes
 *   - class_id + class_name
 *   - items（整体替换；前端可在本地修改 is_key/deep_analysis 后整体 PATCH）
 *   - answer_key（同上）
 *   - paper_name
 */
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT * FROM lesson_preps WHERE id = ?`).get(params.id) as DBRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '备课不存在' }, { status: 404 })
  }

  try {
    const body = await req.json() as {
      teacher_notes?: string
      class_id?: number | null
      class_name?: string
      items?: LessonPrepItem[]
      answer_key?: Record<string, string> | null
      paper_name?: string
    }
    const updates: string[] = []
    const values: unknown[] = []

    if (typeof body.teacher_notes === 'string') {
      updates.push('teacher_notes = ?')
      values.push(body.teacher_notes)
    }
    if (Object.prototype.hasOwnProperty.call(body, 'class_id')) {
      updates.push('class_id = ?')
      values.push(body.class_id ?? null)
      updates.push('class_name = ?')
      values.push(body.class_name || '')
    }
    if (Array.isArray(body.items)) {
      const clean: LessonPrepItem[] = []
      for (const raw of body.items) {
        const it = sanitizeItem(raw)
        if (it) clean.push(it)
      }
      updates.push('items_json = ?')
      values.push(JSON.stringify(clean))
    }
    if (Object.prototype.hasOwnProperty.call(body, 'answer_key')) {
      updates.push('answer_key_json = ?')
      values.push(body.answer_key ? JSON.stringify(body.answer_key) : null)
    }
    if (typeof body.paper_name === 'string' && body.paper_name.trim()) {
      updates.push('paper_name = ?')
      values.push(body.paper_name.trim())
    }

    if (updates.length === 0) {
      return NextResponse.json({ ok: true })
    }
    updates.push(`updated_at = datetime('now','localtime')`)
    values.push(params.id)
    db.prepare(`UPDATE lesson_preps SET ${updates.join(', ')} WHERE id = ?`).run(...values)
    const updated = db.prepare(`SELECT * FROM lesson_preps WHERE id = ?`).get(params.id) as DBRow
    return NextResponse.json(rowToDetail(updated))
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '更新失败' }, { status: 400 })
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT owner_teacher_id FROM lesson_preps WHERE id = ?`).get(params.id) as { owner_teacher_id: number | null } | undefined
  if (!row || !isOwnedBy(row, scope)) {
    return NextResponse.json({ error: '备课不存在' }, { status: 404 })
  }
  db.prepare(`DELETE FROM lesson_preps WHERE id = ?`).run(params.id)
  return NextResponse.json({ ok: true })
}
