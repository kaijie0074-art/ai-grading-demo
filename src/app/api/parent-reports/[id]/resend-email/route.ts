import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { sendReportEmail } from '@/lib/mail'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * Feature ④: 重新发送家长报告邮件
 * POST /api/parent-reports/[id]/resend-email
 *
 * 不改 status，只重试发送并把结果写回 delivery_* 字段。
 * 失败原因（缺邮箱 / 缺 API key / Resend 错误）统一通过 200 响应里的 ok=false 报出，
 * 让前端能在"送达状态卡"里展示，不靠 HTTP 错误码区分业务结果。
 */
export async function POST(
  _request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const report = db.prepare('SELECT id, student_name, period, share_token, owner_teacher_id FROM parent_reports WHERE id = ?').get(id) as
      | { id: number; student_name: string; period: string; share_token: string | null; owner_teacher_id?: number | null }
      | undefined
    if (!report || !isOwnedBy(report, scope)) {
      return NextResponse.json({ error: '报告不存在' }, { status: 404 })
    }

    const student = db.prepare('SELECT parent_email FROM students WHERE name = ? ORDER BY id DESC LIMIT 1').get(report.student_name) as
      | { parent_email: string | null }
      | undefined
    const parentEmail = student?.parent_email?.trim() || ''
    const now = "datetime('now', 'localtime')"

    if (!parentEmail) {
      db.prepare(`UPDATE parent_reports SET delivery_method = 'manual', delivery_attempted_at = ${now}, delivery_success = 0, delivery_error = ? WHERE id = ?`).run('家长邮箱未填写', id)
      const row = db.prepare('SELECT delivery_method, delivery_attempted_at, delivery_success, delivery_error FROM parent_reports WHERE id = ?').get(id)
      return NextResponse.json({ ok: false, error: '家长邮箱未填写', ...(row as object) })
    }

    const appUrl = process.env.APP_URL || 'http://localhost:3000'
    const reportLink = `${appUrl}/p/report/${report.share_token || ''}`

    let result
    try {
      result = await sendReportEmail({
        to: parentEmail,
        studentName: report.student_name,
        period: report.period,
        reportLink,
      })
    } catch (e: unknown) {
      result = { ok: false, error: e instanceof Error ? e.message : 'Unknown error' }
    }

    db.prepare(`UPDATE parent_reports SET delivery_method = 'email', delivery_attempted_at = ${now}, delivery_success = ?, delivery_error = ? WHERE id = ?`).run(
      result.ok ? 1 : 0,
      result.ok ? null : (result.error || '未知错误'),
      id,
    )

    const row = db.prepare('SELECT delivery_method, delivery_attempted_at, delivery_success, delivery_error FROM parent_reports WHERE id = ?').get(id)
    return NextResponse.json({ ok: result.ok, error: result.ok ? undefined : result.error, ...(row as object) })
  } catch (error: unknown) {
    return apiError(error, '重新发送邮件失败', '发送失败')
  }
}
