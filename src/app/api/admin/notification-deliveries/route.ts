import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// item 19: 通知渠道发送记录（管理员可见，观测通知渠道抽象层的发送/失败/跳过情况）
export async function GET() {
  const scope = await requireAdmin()
  if (scope instanceof NextResponse) return scope
  try {
    const deliveries = db
      .prepare(
        `SELECT id, channel, recipient, subject, status, error, created_at
         FROM notification_deliveries
         ORDER BY id DESC
         LIMIT 50`,
      )
      .all()
    const stats = db
      .prepare(`SELECT status, COUNT(*) AS count FROM notification_deliveries GROUP BY status`)
      .all() as { status: string; count: number }[]
    return NextResponse.json({ deliveries, stats })
  } catch (error) {
    return apiError(error, '获取通知发送记录错误', '获取失败')
  }
}
