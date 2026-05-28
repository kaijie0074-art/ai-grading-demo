/**
 * 共享 AI 客户端 helper
 *
 * 痛点：xiaomimimo 网关偶发超时 / 短暂 502，SDK 默认 timeout 不够长、不自动重试，
 * 导致解析试卷 / 扫描 / 深度解析 等长任务报 read ETIMEDOUT。
 *
 * 这里包了一层：
 *   - timeout 5 分钟（多数 AI 任务最长 1-3 分钟，留余量）
 *   - 自动重试 2 次（针对 503/504/网络抖动）
 *
 * 流式调用可以单独覆盖 timeout（streaming 不会卡这个 timeout 在每个 chunk 上）。
 */

const AI_TIMEOUT_MS = 300_000
const AI_MAX_RETRIES = 2

export interface AIClientOptions {
  /** 覆盖默认 timeout（毫秒）。流式任务通常用 600_000 给收完整 stream 的余地 */
  timeout?: number
  /** 覆盖重试次数。AI 抓取类任务可以设 0，避免被错误重复消耗 token */
  maxRetries?: number
  /** 覆盖 baseURL（用于 vision 等单独的 endpoint） */
  baseURL?: string
}

export async function getAnthropicClient(opts: AIClientOptions = {}) {
  const Anthropic = (await import('@anthropic-ai/sdk')).default
  const baseRaw = opts.baseURL ?? process.env.ANTHROPIC_BASE_URL ?? ''
  // anthropic SDK 内部会自己拼 /v1，传 baseURL 别带 /v1 结尾
  const baseURL = baseRaw.replace(/\/v1\/?$/, '')
  return new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    baseURL,
    timeout: opts.timeout ?? AI_TIMEOUT_MS,
    maxRetries: opts.maxRetries ?? AI_MAX_RETRIES,
  })
}

export async function getOpenAIClient(opts: AIClientOptions = {}) {
  const OpenAI = (await import('openai')).default
  return new OpenAI({
    apiKey: process.env.ANTHROPIC_API_KEY,
    baseURL: opts.baseURL ?? process.env.ANTHROPIC_BASE_URL,
    timeout: opts.timeout ?? AI_TIMEOUT_MS,
    maxRetries: opts.maxRetries ?? AI_MAX_RETRIES,
  })
}

/** 判断当前 baseURL 走哪条路（Anthropic 格式还是 OpenAI 兼容格式） */
export function isAnthropicEndpoint(): boolean {
  const baseURL = process.env.ANTHROPIC_BASE_URL || ''
  return baseURL.includes('anthropic')
}
