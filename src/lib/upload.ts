import { NextResponse } from 'next/server'

/**
 * 上传文件统一安全校验。
 * - 大小上限：未限制时超大文件会 `arrayBuffer()` 全量入内存，可 OOM 打挂进程。
 * - 文件名清洗：用户可控的 `file.name` 若直接拼进保存路径，可路径穿越写到目录外。
 */

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024 // 20 MB

type TakeResult =
  | { ok: true; file: File }
  | { ok: false; res: NextResponse }

/**
 * 从 FormData 取出 `file` 字段并做安全校验。
 * 用法：
 *   const up = takeUploadFile(formData)
 *   if (!up.ok) return up.res
 *   const file = up.file   // 已是合法 File，类型收窄
 */
export function takeUploadFile(formData: FormData, maxBytes = MAX_UPLOAD_BYTES): TakeResult {
  const file = formData.get('file')
  if (!file || !(file instanceof File)) {
    return { ok: false, res: NextResponse.json({ error: '请上传文件' }, { status: 400 }) }
  }
  if (file.size === 0) {
    return { ok: false, res: NextResponse.json({ error: '文件为空' }, { status: 400 }) }
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      res: NextResponse.json(
        { error: `文件过大，最大 ${Math.round(maxBytes / 1024 / 1024)} MB` },
        { status: 413 },
      ),
    }
  }
  return { ok: true, file }
}

/**
 * 把上传文件名清洗成安全的磁盘文件名：
 * 去掉所有路径成分，只保留字母/数字/下划线/点/连字符/中文，并消除 `..`。
 */
export function safeFileName(name: string): string {
  const base = (name || 'file').split(/[\\/]/).pop() || 'file'
  const cleaned = base.replace(/[^\w.一-龥-]/g, '_').replace(/\.{2,}/g, '_')
  return cleaned.slice(0, 120) || 'file'
}
