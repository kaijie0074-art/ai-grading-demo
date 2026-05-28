/**
 * 客户端统一 fetch 封装（TD-4 数据层）。
 *
 * 收敛各页面重复的样板：fetch → response.ok 判断 → errorData.error 解析。
 * - 非 2xx 时抛 ApiError，message 取后端返回的 { error } 字段
 *   （后端 AI 路由的 error 已被 friendlyAIError 翻译成友好中文）
 * - 仅处理 JSON 接口；文件上传等 FormData 场景仍由各页面自行 fetch
 */

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** 从失败响应里尽量取出后端的 error 文案，取不到则用 HTTP 状态兜底。 */
async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json()
    if (data && typeof data.error === 'string' && data.error) return data.error
  } catch {
    /* 响应不是 JSON，落到兜底文案 */
  }
  return `请求失败（${res.status}）`
}

/** GET 请求，返回解析后的 JSON。支持 AbortSignal。 */
export async function apiGet<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new ApiError(await parseError(res), res.status)
  return res.json() as Promise<T>
}

export type MutationMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE'

/**
 * 写请求（POST/PUT/PATCH/DELETE）。
 * body 为对象时自动 JSON.stringify + 设置 Content-Type；省略 body 时不带请求体。
 * 响应体为空（部分 DELETE）时返回 undefined。
 */
export async function apiSend<T = unknown>(
  url: string,
  method: MutationMethod,
  body?: unknown,
): Promise<T> {
  const init: RequestInit = { method }
  if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  const res = await fetch(url, init)
  if (!res.ok) throw new ApiError(await parseError(res), res.status)
  const text = await res.text()
  return (text ? JSON.parse(text) : undefined) as T
}

/** 把任意错误转成可展示的文案，统一各页面 catch 块的 `err instanceof Error ? ...` 写法。 */
export function errorMessage(err: unknown, fallback = '操作失败，请稍后重试'): string {
  return err instanceof Error && err.message ? err.message : fallback
}
