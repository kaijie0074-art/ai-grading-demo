import { NextRequest, NextResponse } from 'next/server'
import { requireTeacher } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { listNotifications, unreadCount, markRead, markAllRead } from '@/lib/notifications'

// GET: 当前教师的通知列表 + 未读数（顶栏铃铛轮询）
export async function GET() {
  const auth = await requireTeacher()
  if (auth instanceof NextResponse) return auth
  try {
    return NextResponse.json({
      notifications: listNotifications(auth.teacherId, 30),
      unread: unreadCount(auth.teacherId),
    })
  } catch (error) {
    return apiError(error, '通知列表获取失败', '获取失败')
  }
}

// POST: 标记已读。body { action: 'read', id } 或 { action: 'read-all' }
export async function POST(req: NextRequest) {
  const auth = await requireTeacher()
  if (auth instanceof NextResponse) return auth
  try {
    const body = (await req.json().catch(() => ({}))) as { action?: string; id?: number }
    if (body.action === 'read-all') {
      markAllRead(auth.teacherId)
    } else if (body.action === 'read' && typeof body.id === 'number') {
      markRead(auth.teacherId, body.id)
    } else {
      return NextResponse.json({ error: '参数错误' }, { status: 400 })
    }
    return NextResponse.json({ ok: true, unread: unreadCount(auth.teacherId) })
  } catch (error) {
    return apiError(error, '通知标记失败', '操作失败')
  }
}
