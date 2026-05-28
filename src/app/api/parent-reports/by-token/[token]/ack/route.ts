import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'

// POST: 家长点击"已收到 👍"
// Feature ③: viewed_at = 打开过；这里只用于"显式确认"。由于不新增字段，SQL 上等价于补打一次 viewed_at
// （幂等：WHERE parent_viewed_at IS NULL 保证不会覆盖已有值）。前端用 localStorage 标记"是否显式点击过"。
export async function POST(_req: NextRequest, { params }: { params: { token: string } }) {
  const { token } = params

  if (!token || token.length < 16) {
    return NextResponse.json({ error: '无效的链接' }, { status: 400 })
  }

  // 仅首次写入；已确认过的 POST 不再覆盖
  db.prepare(`
    UPDATE parent_reports
    SET parent_viewed_at = datetime('now', 'localtime')
    WHERE share_token = ? AND parent_viewed_at IS NULL
  `).run(token)

  const row = db.prepare(`
    SELECT parent_viewed_at FROM parent_reports WHERE share_token = ?
  `).get(token) as { parent_viewed_at: string | null } | undefined

  if (!row) {
    return NextResponse.json({ error: '报告不存在' }, { status: 404 })
  }

  return NextResponse.json({ ok: true, parent_viewed_at: row.parent_viewed_at })
}
