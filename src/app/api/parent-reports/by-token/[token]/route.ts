import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'

// GET: 通过 share_token 获取家长周报（只读，公开接口）
// Feature ③: 首次打开时幂等写入 parent_viewed_at，并返回反馈相关字段
export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  const { token } = params

  if (!token || token.length < 16) {
    return NextResponse.json({ error: '无效的链接' }, { status: 400 })
  }

  // 幂等：仅当 parent_viewed_at IS NULL 时写入当前时间戳。WHERE 条件保证不会覆盖已有值。
  db.prepare(`
    UPDATE parent_reports
    SET parent_viewed_at = datetime('now', 'localtime')
    WHERE share_token = ? AND parent_viewed_at IS NULL
  `).run(token)

  const report = db.prepare(`
    SELECT pr.id, pr.student_name, pr.period, pr.final_content, pr.source_data_json,
           pr.status, pr.report_type, pr.created_at, pr.homework_id,
           pr.parent_viewed_at, pr.parent_feedback, pr.parent_feedback_at,
           pr.teacher_reply, pr.teacher_reply_at,
           h.title AS homework_title, h.subject, c.name AS class_name
    FROM parent_reports pr
    LEFT JOIN objective_homeworks h ON h.id = pr.homework_id
    LEFT JOIN classes c ON c.id = h.class_id
    WHERE pr.share_token = ?
  `).get(token) as Record<string, unknown> | undefined

  if (!report) {
    return NextResponse.json({ error: '报告不存在或链接已失效' }, { status: 404 })
  }

  // Parse source_data_json
  let sourceData = null
  if (report.source_data_json && typeof report.source_data_json === 'string') {
    try { sourceData = JSON.parse(report.source_data_json as string) } catch { /* ignore */ }
  }

  return NextResponse.json({
    ...report,
    source_data_json: undefined,
    sourceData,
  })
}
