import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 获取单个教学报告
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const report = db.prepare('SELECT * FROM class_teaching_reports WHERE id = ?').get(Number(params.id)) as Record<string, unknown> | undefined
    if (!report || !isOwnedBy(report as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '未找到该报告' }, { status: 404 })
    }
    return NextResponse.json(report)
  } catch (error: unknown) {
    return apiError(error, '获取教学报告失败', '获取失败')
  }
}

// PUT: 更新报告状态
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { status } = body as { status: string }

    if (!status) {
      return NextResponse.json({ error: '缺少状态参数' }, { status: 400 })
    }

    const reportId = Number(params.id)
    const existing = db.prepare('SELECT * FROM class_teaching_reports WHERE id = ?').get(reportId) as Record<string, unknown> | undefined
    if (!existing || !isOwnedBy(existing as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '未找到该报告' }, { status: 404 })
    }

    if (status === 'reviewed') {
      db.prepare(`
        UPDATE class_teaching_reports SET
          status = 'reviewed',
          reviewed_at = datetime('now', 'localtime'),
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(reportId)
    } else if (status === 'draft') {
      db.prepare(`
        UPDATE class_teaching_reports SET
          status = 'draft',
          reviewed_at = NULL,
          updated_at = datetime('now', 'localtime')
        WHERE id = ?
      `).run(reportId)
    }

    const updated = db.prepare('SELECT * FROM class_teaching_reports WHERE id = ?').get(reportId)
    return NextResponse.json(updated)
  } catch (error: unknown) {
    return apiError(error, '更新教学报告失败', '更新失败')
  }
}

// DELETE: 删除教学报告
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const reportId = Number(params.id)
    const existing = db.prepare('SELECT owner_teacher_id FROM class_teaching_reports WHERE id = ?').get(reportId) as { owner_teacher_id?: number | null } | undefined
    if (!existing || !isOwnedBy(existing, scope)) {
      return NextResponse.json({ error: '未找到该报告' }, { status: 404 })
    }
    db.prepare('DELETE FROM class_teaching_reports WHERE id = ?').run(reportId)
    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除教学报告失败', '删除失败')
  }
}
