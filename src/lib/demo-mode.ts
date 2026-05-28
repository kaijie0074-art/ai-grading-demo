/**
 * Demo 模式开关。
 *
 * 整套作品集演示版的入口：DEMO_MODE=1 时启用自动登录、限流、Mimo OCR 降级、banner 等；
 * 自用版本（未设 DEMO_MODE）所有行为完全保持现状。
 *
 * 所有 demo 行为都应该 if (isDemoMode()) 包起来，确保单一代码库同时服务两种部署。
 */

export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === '1' || process.env.DEMO_MODE === 'true'
}

/**
 * Demo 共享账号 username。reset 脚本会确保这个账号存在。
 */
export const DEMO_TEACHER_USERNAME = 'demo_teacher'

/**
 * 每 IP 每小时调 AI 的次数上限（解析备课 / 同类题 / 深度解析 等都计数）。
 */
export const DEMO_PER_IP_HOURLY_LIMIT = 5

/**
 * 全站每天调 AI 的总次数上限，防恶意刷流量烧 token。
 */
export const DEMO_DAILY_TOTAL_LIMIT = 100

/**
 * 数据 reset 周期（小时）。banner 会展示。
 */
export const DEMO_RESET_INTERVAL_HOURS = 6
