/**
 * Demo 版 AI 端点的限流。
 *
 * 在每个调 AI 的 API route 顶部调用 `enforceDemoAILimit(req)`，返回 NextResponse 表示已超限要直接返回；
 * 返回 null 表示通过，继续往下走。
 *
 * 限流维度：
 * 1. 每 IP 每小时 DEMO_PER_IP_HOURLY_LIMIT 次
 * 2. 全站每天 DEMO_DAILY_TOTAL_LIMIT 次（防恶意刷流量烧 token）
 *
 * 非 DEMO_MODE 直接返回 null，自用版本完全不受影响。
 */

import { NextResponse } from 'next/server'
import { rateLimit, clientIp } from './rate-limit'
import {
  isDemoMode,
  DEMO_PER_IP_HOURLY_LIMIT,
  DEMO_DAILY_TOTAL_LIMIT,
} from './demo-mode'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
const GLOBAL_KEY = 'demo:ai:global'

export function enforceDemoAILimit(req: Request): NextResponse | null {
  if (!isDemoMode()) return null

  const ip = clientIp(req)
  const perIpKey = `demo:ai:ip:${ip}`

  // 先检查全站日上限（不计数，只判断；用 peek 防止"先扣再发现没额度"）
  const ipResult = rateLimit(perIpKey, DEMO_PER_IP_HOURLY_LIMIT, HOUR_MS)
  if (!ipResult.allowed) {
    return NextResponse.json(
      {
        error: '演示版每小时最多调 AI ' + DEMO_PER_IP_HOURLY_LIMIT + ' 次。',
        demo_limit: 'per_ip_hourly',
        retry_after_sec: ipResult.retryAfterSec,
        hint: '想测试更多功能？这是作品集演示版，完整版请联系作者。',
      },
      { status: 429, headers: { 'Retry-After': String(ipResult.retryAfterSec) } },
    )
  }

  const globalResult = rateLimit(GLOBAL_KEY, DEMO_DAILY_TOTAL_LIMIT, DAY_MS)
  if (!globalResult.allowed) {
    return NextResponse.json(
      {
        error: '今日演示版 AI 总额度已用完，请明天再试。',
        demo_limit: 'global_daily',
        retry_after_sec: globalResult.retryAfterSec,
        hint: '这是作品集演示版，总额度用于防止恶意刷流量。每日重置。',
      },
      { status: 429, headers: { 'Retry-After': String(globalResult.retryAfterSec) } },
    )
  }

  return null
}
