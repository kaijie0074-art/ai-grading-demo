import db from '@/lib/db'
import { sendReportEmail } from '@/lib/mail'

/**
 * 家长周报投递：状态转为 'sent' 时触发家长邮件通知。
 *
 * 关键设计（供单份 PUT 与批量发送复用）：
 * - 业务状态由调用方先 UPDATE 落库；本函数只负责发邮件并记录 delivery_* 结果。
 * - 邮件失败不抛错——教师可在详情页「重新发送」重试，不应阻塞状态更新。
 */
export async function triggerDelivery(reportId: number): Promise<void> {
  const report = db
    .prepare('SELECT id, student_name, period, share_token FROM parent_reports WHERE id = ?')
    .get(reportId) as
    | { id: number; student_name: string; period: string; share_token: string | null }
    | undefined
  if (!report) return

  // parent_reports 只存 student_name，没有 student_id 外键，按姓名取家长邮箱
  const student = db
    .prepare('SELECT parent_email FROM students WHERE name = ? ORDER BY id DESC LIMIT 1')
    .get(report.student_name) as { parent_email: string | null } | undefined
  const now = "datetime('now', 'localtime')"
  const parentEmail = student?.parent_email?.trim() || ''

  if (!parentEmail) {
    db.prepare(
      `UPDATE parent_reports SET delivery_method = 'manual', delivery_attempted_at = ${now}, delivery_success = 0, delivery_error = ? WHERE id = ?`,
    ).run('家长邮箱未填写', reportId)
    return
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
  db.prepare(
    `UPDATE parent_reports SET delivery_method = 'email', delivery_attempted_at = ${now}, delivery_success = ?, delivery_error = ? WHERE id = ?`,
  ).run(result.ok ? 1 : 0, result.ok ? null : result.error || '未知错误', reportId)
}
