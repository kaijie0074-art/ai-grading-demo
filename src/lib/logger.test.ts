import { describe, it, expect, vi, afterEach } from 'vitest'
import { logger } from './logger'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('logger', () => {
  it('error 走 console.error，并带 [ERROR] 级别标签', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    logger.error('出错了', { code: 1 })
    expect(spy).toHaveBeenCalledOnce()
    expect(String(spy.mock.calls[0][0])).toContain('[ERROR]')
    // 透传原始参数
    expect(spy.mock.calls[0]).toContain('出错了')
  })

  it('warn 走 console.warn，并带 [WARN] 级别标签', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    logger.warn('提醒')
    expect(spy).toHaveBeenCalledOnce()
    expect(String(spy.mock.calls[0][0])).toContain('[WARN]')
  })

  it('info 走 console.log，并带 [INFO] 级别标签', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    logger.info('信息')
    expect(spy).toHaveBeenCalledOnce()
    expect(String(spy.mock.calls[0][0])).toContain('[INFO]')
  })

  it('日志前缀含 ISO 时间戳', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    logger.error('x')
    expect(String(spy.mock.calls[0][0])).toMatch(/\[\d{4}-\d{2}-\d{2}T[\d:.]+Z\]/)
  })
})
