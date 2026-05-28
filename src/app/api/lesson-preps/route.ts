import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { sanitizeItem, type LessonPrepItem } from '@/lib/lesson-prep'

interface CreateBody {
  paper_name: string
  subject?: string
  grade?: string
  material_type?: string
  lesson_summary?: string
  items: LessonPrepItem[]
  answer_key?: Record<string, string> | null
  teacher_notes?: string
  class_id?: number | null
  class_name?: string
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
    SELECT id, paper_name, subject, grade, material_type, class_id, class_name, items_json, created_at, updated_at
    FROM lesson_preps
    ${whereSql}
    ORDER BY updated_at DESC
  `).all(...params) as Array<{ id: number; paper_name: string; subject: string; grade: string; material_type: string; class_id: number | null; class_name: string; items_json: string; created_at: string; updated_at: string }>

  // 汇总信息：题数 / 重点题数
  const out = rows.map(r => {
    let items: LessonPrepItem[] = []
    try { items = JSON.parse(r.items_json) } catch { /* ignore */ }
    return {
      id: r.id,
      paper_name: r.paper_name,
      subject: r.subject,
      grade: r.grade,
      material_type: r.material_type,
      class_id: r.class_id,
      class_name: r.class_name,
      total_items: items.length,
      key_items: items.filter(i => i.is_key).length,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }
  })
  return NextResponse.json(out)
}

export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  try {
    const body = (await req.json()) as CreateBody
    if (!body.paper_name || !body.paper_name.trim()) {
      return NextResponse.json({ error: 'paper_name 必填' }, { status: 400 })
    }
    const items: LessonPrepItem[] = []
    if (Array.isArray(body.items)) {
      for (const raw of body.items) {
        const it = sanitizeItem(raw)
        if (it) items.push(it)
      }
    }
    const info = db.prepare(`
      INSERT INTO lesson_preps (paper_name, subject, grade, material_type, lesson_summary, items_json, answer_key_json, teacher_notes, class_id, class_name, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      body.paper_name.trim(),
      body.subject || '',
      body.grade || '',
      body.material_type || '',
      body.lesson_summary || '',
      JSON.stringify(items),
      body.answer_key ? JSON.stringify(body.answer_key) : null,
      body.teacher_notes || '',
      body.class_id ?? null,
      body.class_name || '',
      scope.teacherId,
    )
    return NextResponse.json({ id: info.lastInsertRowid })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '创建失败' }, { status: 400 })
  }
}
