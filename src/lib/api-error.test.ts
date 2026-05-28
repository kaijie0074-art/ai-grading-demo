import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { apiError } from './api-error'

beforeEach(() => {
  // apiError 内部会 logger.error → console.error，测试时静音以保持输出干净
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('apiError', () => {
  it('Error 实例：用其 message，默认 500', async () => {
    const res = apiError(new Error('数据库炸了'), '保存失败')
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: '数据库炸了' })
  })

  it('非 Error 输入：回退到 fallback 文案', async () => {
    const res = apiError('一个裸字符串', '保存失败', '保存失败了')
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: '保存失败了' })
  })

  it('fallback 缺省时用默认值"操作失败"', async () => {
    const res = apiError(undefined, '操作失败')
    expect(await res.json()).toEqual({ error: '操作失败' })
  })

  it('可自定义 HTTP 状态码', async () => {
    const res = apiError(new Error('找不到'), '查询失败', '查询失败', 404)
    expect(res.status).toBe(404)
  })

  it('始终把错误写入服务端日志', () => {
    apiError(new Error('x'), '某操作错误')
    expect(console.error).toHaveBeenCalled()
  })
})
