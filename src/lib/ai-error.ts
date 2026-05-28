/**
 * 把 AI SDK / 网络 / 鉴权等底层错误翻译成对用户友好的中文文案。
 *
 * 应用场景：AI 路由的 try-catch 中，避免把 SDK 原始报错（例如 OpenAI SDK 报
 * "The OPENAI_API_KEY environment variable is missing or empty..." — 即使项目用 Anthropic）
 * 直接通过 NextResponse.json({ error }) 暴露给前端 / 老师。
 *
 * 非开发模式下不输出原始栈信息，避免泄漏内部细节。
 */
export function friendlyAIError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  if (/OPENAI_API_KEY|ANTHROPIC_API_KEY|apiKey|api[_ ]?key/i.test(msg)) {
    return 'AI 服务未配置，请联系管理员在 .env.local 中配置 ANTHROPIC_API_KEY'
  }
  if (/ECONNREFUSED|ENOTFOUND|fetch failed|network/i.test(msg)) {
    return 'AI 服务连接失败，请检查网络后重试'
  }
  if (/timeout|timed out/i.test(msg)) {
    return 'AI 响应超时，请稍后重试'
  }
  if (/quota|rate.?limit|429/i.test(msg)) {
    return 'AI 服务超出配额或频率限制，请稍后再试'
  }
  if (/401|403|unauthor/i.test(msg)) {
    return 'AI 服务认证失败，请检查 API Key 是否有效'
  }
  return (
    'AI 调用失败，请稍后重试' +
    (process.env.NODE_ENV === 'development' ? `（开发模式: ${msg.slice(0, 200)}）` : '')
  )
}
