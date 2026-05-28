'use client'

/**
 * 统一 GET 数据获取 hook（TD-4 数据层）。
 *
 * 收敛各页面重复的 `useState(data) + useState(loading) + useState(error) + useEffect(fetch)`
 * 样板。额外处理两件容易漏的事：
 * - url 变化 / 组件卸载时 abort 旧请求，避免 setState on unmounted
 * - url 传 null 时跳过请求（依赖项尚未就绪的场景）
 *
 * 写操作请直接用 `@/lib/api-client` 的 apiSend，成功后调用本 hook 的 refetch。
 */

import { useCallback, useEffect, useState } from 'react'
import { apiGet } from '@/lib/api-client'

export interface UseApiResult<T> {
  data: T | undefined
  loading: boolean
  error: string
  /** 重新拉取数据 */
  refetch: () => void
  /** 本地直接改数据（乐观更新用） */
  setData: React.Dispatch<React.SetStateAction<T | undefined>>
}

export function useApi<T>(url: string | null): UseApiResult<T> {
  const [data, setData] = useState<T>()
  const [loading, setLoading] = useState(url !== null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)

  const refetch = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (url === null) {
      setLoading(false)
      return
    }
    const ctrl = new AbortController()
    setLoading(true)
    setError('')
    apiGet<T>(url, ctrl.signal)
      .then((d) => setData(d))
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === 'AbortError') return
        setError(e instanceof Error && e.message ? e.message : '加载失败')
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false)
      })
    return () => ctrl.abort()
  }, [url, tick])

  return { data, loading, error, refetch, setData }
}
