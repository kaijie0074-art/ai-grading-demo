/**
 * 轻量结构化日志。
 *
 * 替代散落各处的裸 console.*：统一加 ISO 时间戳与级别标签，并按环境过滤级别：
 *   - 开发环境：输出全部级别
 *   - 生产环境：debug 级别静默，其余照常输出
 *
 * 调用签名与 console 一致（可变参数），可直接替换 console.error/warn/log。
 * 唯一仍允许直接用 console 的地方就是本文件内部。
 */
type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 }
const MIN_LEVEL: LogLevel = process.env.NODE_ENV === 'production' ? 'info' : 'debug'

function emit(level: LogLevel, args: unknown[]): void {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[MIN_LEVEL]) return
  const prefix = `[${new Date().toISOString()}] [${level.toUpperCase()}]`
  if (level === 'error') console.error(prefix, ...args)
  else if (level === 'warn') console.warn(prefix, ...args)
  else console.log(prefix, ...args)
}

export const logger = {
  debug: (...args: unknown[]) => emit('debug', args),
  info: (...args: unknown[]) => emit('info', args),
  warn: (...args: unknown[]) => emit('warn', args),
  error: (...args: unknown[]) => emit('error', args),
}
