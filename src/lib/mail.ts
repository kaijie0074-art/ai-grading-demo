import { Resend } from 'resend'

/**
 * Feature ④: 报告送达通知 - 邮件发送封装
 *
 * 调用方需要：
 * - process.env.RESEND_API_KEY: Resend SDK 的 API key（缺失则函数明确返回 { ok: false, error }，不静默成功）
 * - process.env.MAIL_FROM: 发件人地址（必须是 Resend 已验证的域名 / 'onboarding@resend.dev'）
 * - process.env.APP_URL: 报告外链 base URL（默认 http://localhost:3000）
 */

interface SendReportEmailParams {
  to: string
  studentName: string
  period: string
  reportLink: string
  teacherName?: string
}

export interface SendReportEmailResult {
  ok: boolean
  error?: string
}

export async function sendReportEmail(params: SendReportEmailParams): Promise<SendReportEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM

  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY 未配置' }
  if (!from) return { ok: false, error: 'MAIL_FROM 未配置' }
  if (!params.to) return { ok: false, error: '收件人邮箱为空' }

  const teacherName = params.teacherName || '砺学班主任'
  const subject = `${params.studentName} · ${params.period} 学习周报`
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
      <h2 style="color: #1a1a1a; font-size: 20px; margin: 0 0 16px 0;">${params.studentName} 同学的 ${params.period} 学习周报</h2>
      <p style="color: #555; line-height: 1.7; margin: 0 0 8px 0;">家长您好，本周报告已生成，请点击下方按钮查看完整内容。</p>
      <p style="margin: 28px 0;">
        <a href="${params.reportLink}" style="display: inline-block; background: #2d6a4f; color: #fff; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 500;">查看完整报告</a>
      </p>
      <p style="color: #888; font-size: 13px; line-height: 1.6; margin: 0 0 8px 0;">如按钮不可点击，请复制此链接到浏览器：<br><a href="${params.reportLink}" style="color: #2d6a4f; word-break: break-all;">${params.reportLink}</a></p>
      <p style="color: #888; font-size: 13px; margin: 32px 0 0 0; border-top: 1px solid #eee; padding-top: 16px;">—— ${teacherName}<br>砺学教培辅助系统</p>
    </div>
  `

  try {
    const resend = new Resend(apiKey)
    const result = await resend.emails.send({
      from,
      to: params.to,
      subject,
      html,
    })
    // resend SDK 在失败时不抛错而是把错误塞进 result.error
    const anyResult = result as { error?: unknown; data?: unknown }
    if (anyResult.error) {
      const errObj = anyResult.error as { message?: string; name?: string }
      return { ok: false, error: errObj?.message || errObj?.name || String(anyResult.error) }
    }
    return { ok: true }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' }
  }
}

/**
 * item 18/19: 通用通知邮件（正向时刻推送、家校留言提醒等）。
 * 复用 Resend 客户端；可选 CTA 按钮。
 */
interface SendNotificationEmailParams {
  to: string
  subject: string
  heading: string
  bodyLines: string[]
  ctaLabel?: string
  ctaLink?: string
  signature?: string
}

export async function sendNotificationEmail(
  params: SendNotificationEmailParams
): Promise<SendReportEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM

  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY 未配置' }
  if (!from) return { ok: false, error: 'MAIL_FROM 未配置' }
  if (!params.to) return { ok: false, error: '收件人邮箱为空' }

  const paragraphs = params.bodyLines
    .map(line => `<p style="color: #555; line-height: 1.7; margin: 0 0 10px 0;">${line}</p>`)
    .join('')
  const cta = params.ctaLabel && params.ctaLink
    ? `<p style="margin: 28px 0;"><a href="${params.ctaLink}" style="display: inline-block; background: #2d6a4f; color: #fff; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 500;">${params.ctaLabel}</a></p>`
    : ''
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
      <h2 style="color: #1a1a1a; font-size: 20px; margin: 0 0 16px 0;">${params.heading}</h2>
      ${paragraphs}
      ${cta}
      <p style="color: #888; font-size: 13px; margin: 32px 0 0 0; border-top: 1px solid #eee; padding-top: 16px;">${params.signature || '砺学教培辅助系统'}</p>
    </div>
  `

  try {
    const resend = new Resend(apiKey)
    const result = await resend.emails.send({ from, to: params.to, subject: params.subject, html })
    const anyResult = result as { error?: unknown; data?: unknown }
    if (anyResult.error) {
      const errObj = anyResult.error as { message?: string; name?: string }
      return { ok: false, error: errObj?.message || errObj?.name || String(anyResult.error) }
    }
    return { ok: true }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' }
  }
}

/**
 * Step 1: 教师密码重置邮件
 * 复用 Resend 客户端 + RESEND_API_KEY / MAIL_FROM。
 */
interface SendPasswordResetEmailParams {
  to: string
  resetLink: string
  username?: string
}

export async function sendPasswordResetEmail(
  params: SendPasswordResetEmailParams
): Promise<SendReportEmailResult> {
  const apiKey = process.env.RESEND_API_KEY
  const from = process.env.MAIL_FROM

  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY 未配置' }
  if (!from) return { ok: false, error: 'MAIL_FROM 未配置' }
  if (!params.to) return { ok: false, error: '收件人邮箱为空' }

  const subject = '砺学教师端 · 重置密码'
  const greeting = params.username ? `${params.username} 老师，您好` : '您好'
  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; color: #1a1a1a;">
      <h2 style="color: #1a1a1a; font-size: 20px; margin: 0 0 16px 0;">重置教师端登录密码</h2>
      <p style="color: #555; line-height: 1.7; margin: 0 0 8px 0;">${greeting}。我们收到了您的密码重置请求，请点击下方按钮完成重置。链接 1 小时内有效。</p>
      <p style="margin: 28px 0;">
        <a href="${params.resetLink}" style="display: inline-block; background: #2d6a4f; color: #fff; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 500;">重置密码</a>
      </p>
      <p style="color: #888; font-size: 13px; line-height: 1.6; margin: 0 0 8px 0;">如按钮不可点击，请复制此链接到浏览器：<br><a href="${params.resetLink}" style="color: #2d6a4f; word-break: break-all;">${params.resetLink}</a></p>
      <p style="color: #888; font-size: 13px; margin: 16px 0 0 0;">如果您没有发起此操作，可忽略本邮件，您的密码不会被更改。</p>
      <p style="color: #888; font-size: 13px; margin: 32px 0 0 0; border-top: 1px solid #eee; padding-top: 16px;">砺学教培辅助系统</p>
    </div>
  `

  try {
    const resend = new Resend(apiKey)
    const result = await resend.emails.send({
      from,
      to: params.to,
      subject,
      html,
    })
    const anyResult = result as { error?: unknown; data?: unknown }
    if (anyResult.error) {
      const errObj = anyResult.error as { message?: string; name?: string }
      return { ok: false, error: errObj?.message || errObj?.name || String(anyResult.error) }
    }
    return { ok: true }
  } catch (e: unknown) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' }
  }
}
