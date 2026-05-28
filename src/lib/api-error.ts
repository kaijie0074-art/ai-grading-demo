import { NextResponse } from 'next/server'
import { logger } from './logger'

/**
 * 统一的 API 错误响应 helper。
 *
 * 收敛此前在 70+ 个路由 catch 块里逐字重复的三行样板：
 *   console.error('XXX错误:', error)
 *   const errorMessage = error instanceof Error ? error.message : 'YYY失败'
 *   return NextResponse.json({ error: errorMessage }, { status: 500 })
 *
 * 响应体形状 { error: string } 与 HTTP 状态码均与原先保持一致，不改变接口契约；
 * 服务端日志经统一 logger.error 输出，便于定位。
 *
 * @param error    catch 到的未知错误
 * @param logLabel 服务端日志前缀（不含冒号，helper 会补）
 * @param fallback error 不是 Error 实例时的兜底文案
 * @param status   HTTP 状态码，默认 500
 */
export function apiError(
  error: unknown,
  logLabel: string,
  fallback = '操作失败',
  status = 500,
): NextResponse {
  logger.error(`${logLabel}:`, error)
  const message = error instanceof Error ? error.message : fallback
  return NextResponse.json({ error: message }, { status })
}
