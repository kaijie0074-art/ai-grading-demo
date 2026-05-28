import { NextResponse } from 'next/server'
import path from 'path'
import fs from 'fs'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 下载 SQLite 数据库文件备份
// 鉴权：整个 .db 文件含全部教师数据，仅限 admin。
export async function GET() {
  try {
    const scope = await requireAdmin()
    if (scope instanceof NextResponse) return scope

    const dbPath = path.join(process.cwd(), 'data', 'app.db')
    if (!fs.existsSync(dbPath)) {
      return NextResponse.json({ error: '数据库文件不存在' }, { status: 404 })
    }

    // 数据库是 WAL 模式：已提交但未 checkpoint 的写入还在 app.db-wal 里。
    // 直接读 app.db 会丢最近事务、甚至内部不一致。先把 WAL 全部折叠进主文件再读。
    db.pragma('wal_checkpoint(TRUNCATE)')

    const buffer = fs.readFileSync(dbPath)
    const filename = `backup-${new Date().toISOString().slice(0, 10)}.db`

    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/x-sqlite3',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': String(buffer.length),
      },
    })
  } catch (error: unknown) {
    return apiError(error, '数据库备份错误', '备份失败')
  }
}
