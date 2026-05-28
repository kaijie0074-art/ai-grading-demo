import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import { triggerDelivery } from '@/lib/parent-report-delivery'

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const report = db.prepare('SELECT * FROM parent_reports WHERE id = ?').get(id) as Record<string, unknown> | undefined

    if (!report || !isOwnedBy(report as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '报告不存在' }, { status: 404 })
    }

    // P6-C: 联表查家长邮箱，用于详情页判断"发送"按钮是否可用
    const student = db.prepare('SELECT parent_email FROM students WHERE name = ? ORDER BY id DESC LIMIT 1').get(report.student_name) as
      | { parent_email: string | null }
      | undefined
    const parentEmail = student?.parent_email || null

    return NextResponse.json({
      ...report,
      record_ids: JSON.parse(report.record_ids as string),
      parent_email: parentEmail,
    })
  } catch (error: unknown) {
    return apiError(error, '获取家长周报详情错误', '获取失败')
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const body = await request.json()

    const report = db.prepare('SELECT * FROM parent_reports WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!report || !isOwnedBy(report as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '报告不存在' }, { status: 404 })
    }

    // 更新最终内容
    if (body.final_content !== undefined) {
      db.prepare('UPDATE parent_reports SET final_content = ?, updated_at = datetime(\'now\', \'localtime\') WHERE id = ?').run(body.final_content, id)
    }

    // Feature ④: 记录原状态用于判断"是否变成 sent"，从 draft/finalized 转 sent 才触发邮件
    const previousStatus = report.status as string
    let shouldTriggerDelivery = false

    // 更新状态
    if (body.status !== undefined) {
      if (!['draft', 'finalized', 'sent'].includes(body.status)) {
        return NextResponse.json({ error: '无效的状态' }, { status: 400 })
      }
      if (body.status === 'sent' && previousStatus !== 'sent') {
        // 状态变为 sent，业务字段先落库，邮件发送 try-catch 单独写 delivery_*
        db.prepare(`UPDATE parent_reports SET status = 'sent', sent_at = datetime('now', 'localtime'), updated_at = datetime('now', 'localtime') WHERE id = ?`).run(id)
        shouldTriggerDelivery = true
      } else {
        db.prepare('UPDATE parent_reports SET status = ?, updated_at = datetime(\'now\', \'localtime\') WHERE id = ?').run(body.status, id)
      }
    }

    // 标记已发送
    if (body.action === 'send') {
      db.prepare(`UPDATE parent_reports SET status = 'sent', sent_at = datetime('now', 'localtime'), sent_by = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(body.sent_by || '', id)
      if (previousStatus !== 'sent') shouldTriggerDelivery = true
    }

    // Feature ④: 触发邮件发送，失败也不抛错（教师可以从详情页"重新发送"按钮重试）
    if (shouldTriggerDelivery) {
      try {
        await triggerDelivery(id)
      } catch (e: unknown) {
        logger.error('邮件触发流程异常（不阻塞状态更新）:', e)
      }
    }

    // 返回更新后的记录
    const updated = db.prepare('SELECT * FROM parent_reports WHERE id = ?').get(id) as Record<string, unknown>
    return NextResponse.json({
      ...updated,
      record_ids: JSON.parse(updated.record_ids as string),
    })
  } catch (error: unknown) {
    return apiError(error, '更新家长周报错误', '更新失败')
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const report = db.prepare('SELECT owner_teacher_id FROM parent_reports WHERE id = ?').get(id) as { owner_teacher_id?: number | null } | undefined
    if (!report || !isOwnedBy(report, scope)) {
      return NextResponse.json({ error: '报告不存在' }, { status: 404 })
    }

    const result = db.prepare('DELETE FROM parent_reports WHERE id = ?').run(id)

    if (result.changes === 0) {
      return NextResponse.json({ error: '报告不存在' }, { status: 404 })
    }

    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除家长周报错误', '删除失败')
  }
}
