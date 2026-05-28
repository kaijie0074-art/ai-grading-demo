import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import { mapLimit } from '@/lib/concurrency'
import { triggerDelivery } from '@/lib/parent-report-delivery'

// 批量发送会逐份发邮件，放宽执行上限避免被平台默认超时掐断
export const maxDuration = 300

interface ReportRow {
  id: number
  status: string
  owner_teacher_id: number | null
}

// item 8: 家长报告批量审核提效
// POST { action: 'finalize' | 'send', ids: number[] }
//   finalize —— 把待审核（draft）报告批量标记为已审核（finalized）
//   send     —— 把 draft/finalized 报告批量标记为已发送（sent）并触发家长邮件
export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = (await request.json().catch(() => ({}))) as {
      action?: string
      ids?: unknown
    }
    const action = body.action
    if (action !== 'finalize' && action !== 'send') {
      return NextResponse.json({ error: '无效的操作' }, { status: 400 })
    }
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((x): x is number => typeof x === 'number')
      : []
    if (ids.length === 0) {
      return NextResponse.json({ error: '请先选择报告' }, { status: 400 })
    }

    // 取出选中报告，逐一做归属校验
    const placeholders = ids.map(() => '?').join(',')
    const rows = db
      .prepare(`SELECT id, status, owner_teacher_id FROM parent_reports WHERE id IN (${placeholders})`)
      .all(...ids) as ReportRow[]
    const owned = rows.filter(r => isOwnedBy(r, scope))

    if (action === 'finalize') {
      // 只处理待审核的，已审核 / 已发送的跳过
      const targets = owned.filter(r => r.status === 'draft')
      const update = db.prepare(
        `UPDATE parent_reports SET status = 'finalized', updated_at = datetime('now','localtime') WHERE id = ?`,
      )
      const tx = db.transaction(() => {
        for (const r of targets) update.run(r.id)
      })
      tx()
      return NextResponse.json({
        processed: targets.length,
        skipped: owned.length - targets.length,
        message: `已审核通过 ${targets.length} 份${
          owned.length - targets.length ? `，跳过 ${owned.length - targets.length} 份（非待审核）` : ''
        }`,
      })
    }

    // action === 'send'：尚未发送的才处理
    const targets = owned.filter(r => r.status !== 'sent')
    const markSent = db.prepare(
      `UPDATE parent_reports SET status = 'sent', sent_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE id = ?`,
    )
    // 状态先逐份落库，再并发发邮件（上限 3，避免邮件服务限流）
    const tx = db.transaction(() => {
      for (const r of targets) markSent.run(r.id)
    })
    tx()
    await mapLimit(targets, 3, async r => {
      try {
        await triggerDelivery(r.id)
      } catch (e) {
        logger.error('批量发送：邮件触发异常（不阻塞）', e)
      }
    })

    return NextResponse.json({
      processed: targets.length,
      skipped: owned.length - targets.length,
      message: `已发送 ${targets.length} 份${
        owned.length - targets.length ? `，跳过 ${owned.length - targets.length} 份（已发送）` : ''
      }`,
    })
  } catch (error) {
    return apiError(error, '批量处理家长周报错误', '操作失败')
  }
}
