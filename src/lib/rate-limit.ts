/**
 * 进程内滑动窗口限流。
 *
 * 本系统是 SQLite 单实例部署，进程内 Map 与数据库一致（都不跨实例），足够用；
 * 若将来多实例部署，需换成 Redis 等共享存储。
 */

interface Bucket { hits: number[] }
const buckets = new Map<string, Bucket>()

let lastSweep = 0
function sweep(now: number) {
  if (now - lastSweep < 60_000) return
  lastSweep = now
  const stale: string[] = []
  buckets.forEach((b, k) => {
    const last = b.hits[b.hits.length - 1] ?? 0
    if (last < now - 3_600_000) stale.push(k)
  })
  for (const k of stale) buckets.delete(k)
}

export interface RateResult {
  allowed: boolean
  /** 超限时，建议多少秒后重试 */
  retryAfterSec: number
}

/**
 * 记一次尝试并判断是否超限（滑动窗口）。
 * @param key 限流键，例如 `login:${username}:${ip}`
 * @param max 窗口内允许的最大次数
 * @param windowMs 窗口长度（毫秒）
 */
export function rateLimit(key: string, max: number, windowMs: number): RateResult {
  const now = Date.now()
  sweep(now)
  let b = buckets.get(key)
  if (!b) { b = { hits: [] }; buckets.set(key, b) }
  b.hits = b.hits.filter(t => t > now - windowMs)
  if (b.hits.length >= max) {
    const retryAfterSec = Math.max(1, Math.ceil((b.hits[0] + windowMs - now) / 1000))
    return { allowed: false, retryAfterSec }
  }
  b.hits.push(now)
  return { allowed: true, retryAfterSec: 0 }
}

/** 只查当前是否已超限，不记录新尝试（用于"先拦截再判定，仅失败才计数"的场景） */
export function rateLimitPeek(key: string, max: number, windowMs: number): RateResult {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b) return { allowed: true, retryAfterSec: 0 }
  const hits = b.hits.filter(t => t > now - windowMs)
  if (hits.length >= max) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) }
  }
  return { allowed: true, retryAfterSec: 0 }
}

/** 成功后清除该键的计数（如登录成功，重置失败计数） */
export function rateLimitReset(key: string): void {
  buckets.delete(key)
}

/** 从请求头里取客户端 IP；取不到回退 'unknown' */
export function clientIp(req: Request): string {
  const h = req.headers
  const xff = h.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return h.get('x-real-ip') || 'unknown'
}
