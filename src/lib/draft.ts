// 学生答题草稿持久化（纯前端 localStorage）
// key 形如 `draft:hw:{hwId}:{studentName}`
// 写入时间戳超过 7 天的草稿读取时直接丢弃

export interface HomeworkDraft {
  answers: Record<string, string>
  practiceAnswers?: Record<number, string[]>
  currentIndex: number
  savedAt: string // ISO timestamp
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000

export function draftKey(hwId: number | string, studentName: string): string {
  return `draft:hw:${hwId}:${studentName}`
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

export function readDraft(
  hwId: number | string,
  studentName: string,
): HomeworkDraft | null {
  if (!isBrowser()) return null
  const key = draftKey(hwId, studentName)
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as HomeworkDraft
    if (!parsed || typeof parsed !== 'object') {
      window.localStorage.removeItem(key)
      return null
    }
    const savedAt = parsed.savedAt ? new Date(parsed.savedAt).getTime() : NaN
    if (!Number.isFinite(savedAt) || Date.now() - savedAt > SEVEN_DAYS_MS) {
      // 过期：直接丢弃
      window.localStorage.removeItem(key)
      return null
    }
    return {
      answers: parsed.answers || {},
      practiceAnswers: parsed.practiceAnswers,
      currentIndex: typeof parsed.currentIndex === 'number' ? parsed.currentIndex : 0,
      savedAt: parsed.savedAt,
    }
  } catch {
    // 解析错误：清掉脏数据
    try {
      window.localStorage.removeItem(key)
    } catch {
      /* ignore */
    }
    return null
  }
}

export function writeDraft(
  hwId: number | string,
  studentName: string,
  data: Omit<HomeworkDraft, 'savedAt'>,
): void {
  if (!isBrowser()) return
  const key = draftKey(hwId, studentName)
  const payload: HomeworkDraft = {
    answers: data.answers || {},
    practiceAnswers: data.practiceAnswers,
    currentIndex: typeof data.currentIndex === 'number' ? data.currentIndex : 0,
    savedAt: new Date().toISOString(),
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(payload))
  } catch {
    /* localStorage 写入失败（quota 等）静默忽略 */
  }
}

export function clearDraft(hwId: number | string, studentName: string): void {
  if (!isBrowser()) return
  try {
    window.localStorage.removeItem(draftKey(hwId, studentName))
  } catch {
    /* ignore */
  }
}

export function hasDraft(hwId: number | string, studentName: string): boolean {
  // 注意：读取时会过滤过期；hasDraft 复用 readDraft 保持一致
  return readDraft(hwId, studentName) !== null
}
