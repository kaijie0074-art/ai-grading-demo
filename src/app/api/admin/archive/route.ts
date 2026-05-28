import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * Group 5 (P1-B): 通用归档 API
 *
 * POST /api/admin/archive
 * body: { entity: 'class'|'student'|'homework'|'report'|'class_teaching_report'|'follow_up_task'|'question'|'exam_import', ids: number[], mode: 'archive'|'restore' }
 *
 * 不删除数据，只切换 archived 0/1。
 */

const ENTITY_TABLE: Record<string, string> = {
  class: 'classes',
  student: 'students',
  homework: 'objective_homeworks',
  report: 'parent_reports',
  class_teaching_report: 'class_teaching_reports',
  follow_up_task: 'follow_up_tasks',
  question: 'questions',
  exam_import: 'exam_imports',
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin()
    if (auth instanceof NextResponse) return auth

    const body = await req.json()
    const { entity, ids, mode } = body as { entity?: string; ids?: number[]; mode?: string }

    if (!entity || !ENTITY_TABLE[entity]) {
      return NextResponse.json({ error: `entity 非法，必须是 ${Object.keys(ENTITY_TABLE).join('|')} 之一` }, { status: 400 })
    }
    if (!Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'ids 必填且非空数组' }, { status: 400 })
    }
    if (mode !== 'archive' && mode !== 'restore') {
      return NextResponse.json({ error: "mode 必须是 'archive' 或 'restore'" }, { status: 400 })
    }

    const table = ENTITY_TABLE[entity]
    const archivedValue = mode === 'archive' ? 1 : 0
    const placeholders = ids.map(() => '?').join(',')

    // 表名经白名单校验，安全拼接
    const result = db.prepare(
      `UPDATE ${table} SET archived = ? WHERE id IN (${placeholders})`
    ).run(archivedValue, ...ids)

    return NextResponse.json({
      ok: true,
      entity,
      mode,
      affected: result.changes,
    })
  } catch (error: unknown) {
    return apiError(error, '归档操作错误')
  }
}
