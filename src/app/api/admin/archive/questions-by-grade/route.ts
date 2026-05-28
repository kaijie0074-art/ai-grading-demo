import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * Group 5 (P1-B): 按年级归档/恢复题目
 *
 * POST /api/admin/archive/questions-by-grade
 * body: { grades: string[], mode: 'archive'|'restore' }
 *
 * 适用场景：「八年级班级要把高一/高二/高三的题目归档」
 */

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin()
    if (auth instanceof NextResponse) return auth

    const body = await req.json()
    const { grades, mode } = body as { grades?: string[]; mode?: string }

    if (!Array.isArray(grades) || grades.length === 0) {
      return NextResponse.json({ error: 'grades 必填且非空数组' }, { status: 400 })
    }
    if (mode !== 'archive' && mode !== 'restore') {
      return NextResponse.json({ error: "mode 必须是 'archive' 或 'restore'" }, { status: 400 })
    }

    const archivedValue = mode === 'archive' ? 1 : 0
    const placeholders = grades.map(() => '?').join(',')
    const result = db.prepare(
      `UPDATE questions SET archived = ? WHERE grade IN (${placeholders})`
    ).run(archivedValue, ...grades)

    return NextResponse.json({ ok: true, mode, affected: result.changes })
  } catch (error: unknown) {
    return apiError(error, '按年级归档题目错误')
  }
}
