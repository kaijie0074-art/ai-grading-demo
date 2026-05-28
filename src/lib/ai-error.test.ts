import { describe, it, expect } from 'vitest'
import { friendlyAIError } from './ai-error'

describe('friendlyAIError', () => {
  it('把缺少 API Key 的错误翻译成"未配置"', () => {
    const msg = friendlyAIError(new Error('The OPENAI_API_KEY environment variable is missing or empty'))
    expect(msg).toBe('AI 服务未配置，请联系管理员在 .env.local 中配置 ANTHROPIC_API_KEY')
  })

  it('把网络拒绝连接翻译成"连接失败"', () => {
    expect(friendlyAIError(new Error('connect ECONNREFUSED 127.0.0.1:443'))).toBe('AI 服务连接失败，请检查网络后重试')
  })

  it('把超时翻译成"响应超时"', () => {
    expect(friendlyAIError(new Error('Request timed out'))).toBe('AI 响应超时，请稍后重试')
  })

  it('把 429 翻译成"超出配额"', () => {
    expect(friendlyAIError(new Error('429 Too Many Requests'))).toBe('AI 服务超出配额或频率限制，请稍后再试')
  })

  it('把 401 翻译成"认证失败"', () => {
    expect(friendlyAIError(new Error('401 Unauthorized'))).toBe('AI 服务认证失败，请检查 API Key 是否有效')
  })

  it('无法归类的错误回退到通用文案', () => {
    expect(friendlyAIError(new Error('某种没见过的内部错误'))).toContain('AI 调用失败')
  })

  it('非 Error 类型的输入也能处理', () => {
    expect(friendlyAIError('plain rate limit hit')).toBe('AI 服务超出配额或频率限制，请稍后再试')
    expect(friendlyAIError(null)).toContain('AI 调用失败')
  })
})
