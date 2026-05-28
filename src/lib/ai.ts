import db from './db'
import { buildWrongAnalysisPrompt } from './prompts'
import { getAnthropicClient, getOpenAIClient, isAnthropicEndpoint } from '@/lib/ai-client'
import { logger } from './logger'
import { parseAIJson } from './ai-json'

// parseAIJson / parseMarkdownReport 已抽到无 db 依赖的 ./ai-json（便于单测）；
// 此处 re-export，既有的 `import { ... } from '@/lib/ai'` 引用路径保持不变。
export { parseAIJson, parseMarkdownReport } from './ai-json'

/* ─────────────────────────────────────────────────────────────────────────
 * 统一 AI 调用层
 *
 * 历史问题：25+ 个路由各自手写
 *   `baseURL.includes('anthropic') ? Anthropic SDK : OpenAI SDK`
 * 两套近乎相同的调用代码（模型选择 / max_tokens / system / JSON 解析）。
 * 这里收敛成 3 个 helper，协议选择沿用 ai-client.isAnthropicEndpoint()：
 *   - callAIText   文本进、文本出
 *   - callAIJson   文本进、JSON 出（内部用 parseAIJson 容错）
 *   - streamAIText 流式，文本增量回调
 *
 * 说明：temperature 只作用于 OpenAI 分支（Anthropic 沿用其默认值，与历史行为一致）。
 * ───────────────────────────────────────────────────────────────────────── */

const ANTHROPIC_FALLBACK_MODEL = 'mimo-v2.5-pro'
const OPENAI_FALLBACK_MODEL = 'gpt-4o'

/* ── AI 调用健壮性：成本兜底 + token 记账 ───────────────────────────────── */

// 进程级 AI 调用安全阀：防止 bug 导致失控循环调用把账单打爆。
// 这是粗粒度兜底，不是按教师的精细配额（精细配额需在路由层按 teacherId 计）。
const AI_CALL_CAP_PER_DAY = Number(process.env.AI_DAILY_CALL_CAP || 5000)
let aiCallDay = ''
let aiCallCount = 0

function trackAICall(): void {
  const today = new Date().toISOString().slice(0, 10)
  if (today !== aiCallDay) { aiCallDay = today; aiCallCount = 0 }
  if (++aiCallCount > AI_CALL_CAP_PER_DAY) {
    throw new Error(`AI 调用已达当日安全上限（${AI_CALL_CAP_PER_DAY} 次/进程），请稍后再试或联系管理员`)
  }
}

function logAIUsage(provider: string, inTok?: number, outTok?: number): void {
  if (inTok != null || outTok != null) {
    logger.info(`[ai] ${provider} tokens in=${inTok ?? '?'} out=${outTok ?? '?'}（今日累计调用 ${aiCallCount}）`)
  }
}

export interface AICallOptions {
  /** 用户提示词 */
  prompt: string
  /** 系统提示词。Anthropic 走 system 参数，OpenAI 走 system message */
  system?: string
  /** 最大输出 token 数 */
  maxTokens: number
  /** 采样温度，仅 OpenAI 分支生效 */
  temperature?: number
  /** OpenAI 是否启用 JSON 模式（response_format）；callAIJson 会自动置为 true */
  json?: boolean
}

/** 统一的「文本进、文本出」AI 调用。返回 trim 过的纯文本，由调用方自行解析。 */
export async function callAIText(opts: AICallOptions): Promise<string> {
  const { prompt, system, maxTokens, temperature, json } = opts
  trackAICall()
  if (isAnthropicEndpoint()) {
    const client = await getAnthropicClient()
    const message = await client.messages.create({
      model: process.env.ANTHROPIC_MODEL || ANTHROPIC_FALLBACK_MODEL,
      max_tokens: maxTokens,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: prompt }],
      thinking: { type: 'disabled' },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any) as {
      content: Array<{ type: string; text: string }>
      stop_reason?: string
      usage?: { input_tokens?: number; output_tokens?: number }
    }
    if (message.stop_reason === 'max_tokens') {
      logger.warn(`[ai] 输出被 max_tokens(${maxTokens}) 截断，结果可能不完整——建议拆分输入或调大 maxTokens`)
    }
    logAIUsage('anthropic', message.usage?.input_tokens, message.usage?.output_tokens)
    const textBlock = message.content.find(c => c.type === 'text')
    if (!textBlock) throw new Error('AI 返回格式错误')
    return textBlock.text.trim()
  }
  const openai = await getOpenAIClient()
  const completion = await openai.chat.completions.create({
    model: process.env.ANTHROPIC_MODEL || OPENAI_FALLBACK_MODEL,
    max_tokens: maxTokens,
    messages: [
      ...(system ? [{ role: 'system' as const, content: system }] : []),
      { role: 'user' as const, content: prompt },
    ],
    ...(temperature != null ? { temperature } : {}),
    ...(json ? { response_format: { type: 'json_object' as const } } : {}),
  })
  if (completion.choices[0]?.finish_reason === 'length') {
    logger.warn(`[ai] 输出被 max_tokens(${maxTokens}) 截断，结果可能不完整——建议拆分输入或调大 maxTokens`)
  }
  logAIUsage('openai', completion.usage?.prompt_tokens, completion.usage?.completion_tokens)
  const content = completion.choices[0]?.message?.content
  if (!content) throw new Error('AI 返回内容为空')
  return content.trim()
}

/** 「文本进、JSON 出」AI 调用，内部用 parseAIJson 做清洗 + 容错修复。 */
export async function callAIJson<T = Record<string, unknown>>(opts: AICallOptions): Promise<T> {
  const raw = await callAIText({ ...opts, json: true })
  return parseAIJson<T>(raw)
}

/** 流式 AI 调用：把文本增量逐段交给 onTextDelta 回调。按 baseURL 自动选协议。
 *
 *  网络可靠性：Mimo 网关偶发 streaming socket idle 超时（read ETIMEDOUT）。这里做了两层防御：
 *    1. SDK client timeout 拉到 10 分钟（默认 5 min 不够长 streaming 任务）
 *    2. catch ETIMEDOUT / ECONNRESET / network error，重试一次完整调用
 *       （注意：streaming 没法断点续传，重试会从头重发；前端 SSE 累积 buffer 会被 reset） */
const STREAM_TIMEOUT_MS = 600_000

async function doStream(
  opts: AICallOptions,
  onTextDelta: (delta: string) => void,
): Promise<void> {
  const { prompt, system, maxTokens, temperature, json } = opts
  if (isAnthropicEndpoint()) {
    const client = await getAnthropicClient({ timeout: STREAM_TIMEOUT_MS })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const stream = (client as any).messages.stream({
      model: process.env.ANTHROPIC_MODEL || ANTHROPIC_FALLBACK_MODEL,
      max_tokens: maxTokens,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: prompt }],
      thinking: { type: 'disabled' },
    })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const event of stream as AsyncIterable<any>) {
      if (event?.type === 'content_block_delta' && event?.delta?.type === 'text_delta') {
        onTextDelta(event.delta.text)
      }
    }
    return
  }
  const openai = await getOpenAIClient({ timeout: STREAM_TIMEOUT_MS })
  const stream = await openai.chat.completions.create({
    model: process.env.ANTHROPIC_MODEL || OPENAI_FALLBACK_MODEL,
    max_tokens: maxTokens,
    messages: [
      ...(system ? [{ role: 'system' as const, content: system }] : []),
      { role: 'user' as const, content: prompt },
    ],
    ...(temperature != null ? { temperature } : {}),
    ...(json ? { response_format: { type: 'json_object' as const } } : {}),
    stream: true,
  })
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content
    if (delta) onTextDelta(delta)
  }
}

function isRetriableNetworkError(err: unknown): boolean {
  if (!err) return false
  const msg = err instanceof Error ? err.message : String(err)
  const code = (err as { code?: string }).code
  return (
    /ETIMEDOUT|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|EAI_AGAIN|network|Connection error|socket hang up/i.test(msg) ||
    code === 'ETIMEDOUT' || code === 'ECONNRESET' || code === 'ECONNREFUSED'
  )
}

export async function streamAIText(
  opts: AICallOptions,
  onTextDelta: (delta: string) => void,
): Promise<void> {
  trackAICall()
  try {
    await doStream(opts, onTextDelta)
  } catch (err) {
    if (!isRetriableNetworkError(err)) throw err
    // 上游 socket 网络层错（ETIMEDOUT 等）— 重试一次
    // 注意：streaming 已 emit 的 deltas 不可撤回，调用方 buffer 会拼接重复内容；
    // 调用方负责处理 idempotency（lesson-prep/parse 用 emittedKeys 去重，单题 deep-analysis 直接覆盖）
    const msg = err instanceof Error ? err.message : String(err)
    logger.warn(`[streamAIText] 网络错误重试一次: ${msg.slice(0, 100)}`)
    trackAICall()
    await doStream(opts, onTextDelta)
  }
}

/**
 * 为错题生成 AI 分析并存库。已有分析则跳过。
 * 返回分析记录或 null（失败时不抛异常）。
 */
export async function generateWrongAnalysis(answerId: number): Promise<Record<string, unknown> | null> {
  // 已有分析则跳过
  const existing = db.prepare('SELECT * FROM wrong_question_analyses WHERE answer_id = ?').get(answerId)
  if (existing) return existing as Record<string, unknown>

  // 查答题记录和题目信息
  const answer = db.prepare(`
    SELECT a.*, q.question_text, q.question_type, q.options, q.explanation, q.knowledge_point
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    WHERE a.id = ?
  `).get(answerId) as Record<string, unknown> | undefined

  if (!answer) return null

  const prompt = buildWrongAnalysisPrompt(
    answer.question_text as string,
    answer.question_type as string,
    answer.options as string,
    answer.student_answer as string,
    answer.standard_answer as string,
    (answer.explanation as string) || '',
    (answer.knowledge_point as string) || ''
  )

  let result: Record<string, unknown>
  try {
    result = await callAIJson({
      prompt,
      system: '你是一位专业的教培机构老师，擅长分析学生错题。请严格按照要求的 JSON 格式输出。',
      maxTokens: 2000,
      temperature: 0.3,
    })
  } catch (err) {
    logger.error('[generateWrongAnalysis] AI 调用失败 answerId=' + answerId, err)
    return null
  }

  // 验证错因标签是否在允许列表中
  const validErrorReasons = ['概念不清', '方法不会', '审题失误', '计算错误', '记忆不牢', '迁移失败', '粗心习惯', '表达不规范']
  const primaryReason = validErrorReasons.includes(result.primaryErrorReason as string) ? (result.primaryErrorReason as string) : ''
  const secondaryReason = validErrorReasons.includes(result.secondaryErrorReason as string) ? (result.secondaryErrorReason as string) : ''

  // 保存
  db.prepare(`
    INSERT OR IGNORE INTO wrong_question_analyses
    (answer_id, test_point, correct_thinking, mistake_reason, problem_reflected, study_suggestion, student_message,
     primary_error_reason, secondary_error_reason, error_reason_explanation, error_reason_confidence, error_reason_source)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ai')
  `).run(
    answerId,
    result.testPoint || '',
    result.correctThinking || '',
    result.mistakeReason || '',
    result.problemReflected || '',
    result.studySuggestion || '',
    result.studentMessage || '',
    primaryReason,
    secondaryReason,
    result.errorReasonExplanation || '',
    result.confidence || 0
  )

  return db.prepare('SELECT * FROM wrong_question_analyses WHERE answer_id = ?').get(answerId) as Record<string, unknown> | null
}
