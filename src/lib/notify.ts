// item 19: 通知渠道抽象层
//
// 把"给家长发一条消息"从具体渠道解耦：邮件已接入 Resend，微信/短信留接入点。
// 调用方只关心"发什么"，不关心"怎么发"；每次发送都落一条 notification_deliveries
// 日志，便于排查与后续对账。新增渠道只需在 sendViaChannel 里加一个分支。

import db from './db'
import { logger } from './logger'
import { sendNotificationEmail } from './mail'

export type NotifyChannel = 'email' | 'wechat' | 'sms'

export interface ChannelMessage {
  channel: NotifyChannel
  recipient: string // email 地址 / 微信 openid / 手机号
  subject: string
  heading: string
  bodyLines: string[]
  ctaLabel?: string
  ctaLink?: string
  signature?: string
  relatedType?: string
  relatedId?: number
}

export interface ChannelResult {
  ok: boolean
  channel: NotifyChannel
  /** 渠道未配置（接入点占位），既非成功也非真正失败 */
  skipped?: boolean
  error?: string
}

function logDelivery(m: ChannelMessage, status: 'sent' | 'failed' | 'skipped', error: string): void {
  try {
    db.prepare(
      `INSERT INTO notification_deliveries (channel, recipient, subject, related_type, related_id, status, error)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(m.channel, m.recipient, m.subject, m.relatedType || '', m.relatedId ?? null, status, error)
  } catch (e) {
    logger.error('[notify] 写 delivery 日志失败：', e instanceof Error ? e.message : e)
  }
}

/**
 * 通过指定渠道发送一条通知。
 * - email：走 Resend（沿用 RESEND_API_KEY / MAIL_FROM 配置）
 * - wechat / sms：接入点占位，当前记 skipped，返回 { ok:false, skipped:true }
 */
export async function sendViaChannel(m: ChannelMessage): Promise<ChannelResult> {
  if (m.channel === 'email') {
    const r = await sendNotificationEmail({
      to: m.recipient,
      subject: m.subject,
      heading: m.heading,
      bodyLines: m.bodyLines,
      ctaLabel: m.ctaLabel,
      ctaLink: m.ctaLink,
      signature: m.signature,
    })
    logDelivery(m, r.ok ? 'sent' : 'failed', r.error || '')
    return { ok: r.ok, channel: 'email', error: r.error }
  }

  if (m.channel === 'wechat' || m.channel === 'sms') {
    // 接入点：服务商 SDK 在此对接。当前未配置，记 skipped 不算失败。
    const note = m.channel === 'wechat' ? '微信渠道尚未对接服务商' : '短信渠道尚未对接服务商'
    logDelivery(m, 'skipped', note)
    return { ok: false, channel: m.channel, skipped: true, error: note }
  }

  return { ok: false, channel: m.channel, error: `未知渠道：${m.channel}` }
}

/**
 * 判断某渠道当前是否可用（已配置）。
 * UI 用它来决定是否展示"通过微信通知"等选项。
 */
export function channelAvailable(channel: NotifyChannel): boolean {
  if (channel === 'email') return !!process.env.RESEND_API_KEY && !!process.env.MAIL_FROM
  return false // wechat / sms 接入点未对接
}
