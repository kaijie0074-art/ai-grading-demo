/**
 * 公式图 OCR 公共库
 *
 * 用 OCR_OPENAI_* 专用 endpoint（gpt-5.5）把 markdown image `![公式](url)` 识别成纯文字。
 * **只这一条路径走 gpt-5.5**，其他所有 AI 走 Mimo（见 memory `ocr-vision-endpoint`）。
 *
 * 两个入口：
 *   - `ocrSingleImage(buf, mime)`：单张图 → 文字
 *   - `ocrAllInText(text)`：扫描文本里所有公式 markdown image，并发 OCR 后替换返回新文本
 *
 * 被这两个路由共用：
 *   - `/api/lesson-preps/[id]/ocr-formulas`（教师手动点"AI 识别公式"按钮）
 *   - `/api/lesson-prep/parse`（docx 上传时自动 OCR，让 AI 看到完整文字题面）
 */

import fs from 'fs'
import path from 'path'
import sharp from 'sharp'
import { buildFormulaOcrPrompt } from './prompts'
import { mapLimit } from './concurrency'
import { logger } from './logger'
import { isDemoMode } from './demo-mode'
import { callVisionWithSystem } from './vision'

const OCR_BASE_URL = process.env.OCR_OPENAI_BASE_URL || ''
const OCR_API_KEY = process.env.OCR_OPENAI_API_KEY || ''
const OCR_MODEL = process.env.OCR_OPENAI_MODEL || 'gpt-4o-mini'

const OCR_CONCURRENCY = 4
const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g

/** OCR 一张公式图：sharp 上采样 + padding → gpt-5.5 vision 识别 → 纯文字。
 *  失败返回空字符串（调用方决定保留原占位或丢弃）。 */
export async function ocrSingleImage(imgBuf: Buffer, mimeType: string = 'image/png'): Promise<string> {
  // 上采样到 600×300 + 30px 白边——避免 vision 因图太小返"内容为空"
  const upscaled = await sharp(imgBuf)
    .resize({ width: 600, height: 300, fit: 'inside', withoutEnlargement: false, background: { r: 255, g: 255, b: 255 } })
    .extend({ top: 30, bottom: 30, left: 30, right: 30, background: { r: 255, g: 255, b: 255 } })
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .png()
    .toBuffer()
  const b64 = upscaled.toString('base64')

  // Demo 版降级：本机 gpt-5.5 公网调不通，改用 Mimo vision（识别率差一点但能跑）
  if (isDemoMode()) {
    try {
      const text = await callVisionWithSystem(
        '你是 OCR 引擎，专门识别图片中的数学公式、字母、符号。任何图都要尽力识别，包括只有一两个字母的简单图。不要拒绝识别。',
        buildFormulaOcrPrompt(),
        b64,
        mimeType,
        200,
      )
      return text.replace(/^["'`]+|["'`]+$/g, '').replace(/^[`]+|[`]+$/g, '').slice(0, 80)
    } catch (e) {
      logger.warn(`[formula-ocr/demo] Mimo vision OCR 失败: ${e instanceof Error ? e.message : String(e)}`)
      return ''
    }
  }

  // 自用版本：本机 gpt-5.5 私有代理
  if (!OCR_BASE_URL || !OCR_API_KEY) {
    logger.warn('[formula-ocr] OCR_OPENAI_BASE_URL / OCR_OPENAI_API_KEY 未配置，跳过 OCR')
    return ''
  }
  const OpenAI = (await import('openai')).default
  const client = new OpenAI({ baseURL: OCR_BASE_URL, apiKey: OCR_API_KEY, timeout: 60_000, maxRetries: 1 })
  try {
    const completion = await client.chat.completions.create({
      model: OCR_MODEL,
      messages: [
        { role: 'system', content: '你是 OCR 引擎，专门识别图片中的数学公式、字母、符号。任何图都要尽力识别，包括只有一两个字母的简单图。不要拒绝识别。' },
        {
          role: 'user',
          content: [
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            { type: 'image_url', image_url: { url: `data:${mimeType};base64,${b64}` } } as any,
            { type: 'text', text: buildFormulaOcrPrompt() },
          ],
        },
      ],
      temperature: 0,
      max_tokens: 200,
    })
    return (completion.choices[0]?.message?.content || '').trim()
      .replace(/^["'`]+|["'`]+$/g, '')   // 去首尾引号
      .replace(/^[`]+|[`]+$/g, '')         // 去 markdown 反引号
      .slice(0, 80)
  } catch (e) {
    logger.warn(`[formula-ocr] OCR 调用失败: ${e instanceof Error ? e.message : String(e)}`)
    return ''
  }
}

/** 把 markdown image url（如 `/uploads/lesson_xxx/images/eq_N.png`）转成本地文件路径 */
function urlToLocalPath(url: string): string {
  return path.join(process.cwd(), 'public', url.replace(/^\//, ''))
}

/** 判断 markdown image 是不是公式（alt='公式' 或 url 含 eq_N），非公式（如配图 [图N]）跳过 */
function isFormulaImage(alt: string, url: string): boolean {
  return alt === '公式' || /\/eq_\d+\.(png|jpe?g)/i.test(url)
}

export interface OcrAllResult {
  newText: string
  ocrCount: number      // 实际成功 OCR 的图数（URL 去重后）
  replacedCount: number // 替换的占位符总数（同 url 多次出现也都替换）
  failedCount: number   // OCR 失败的图数
}

/**
 * 扫描文本里所有公式 markdown image，并发 OCR 后替换。
 *
 * - 同 url 多次出现只调一次 vision（URL 缓存）
 * - OCR 成功 → 用 ` ${文字} ` 包空格替换（防粘字）
 * - OCR 失败 → 保留原 markdown image（前端仍能渲染图）
 * - 非公式 markdown image（如 ![图1](.../img_1.png) 几何配图）不处理
 */
export async function ocrAllInText(text: string, abortSignal?: AbortSignal): Promise<OcrAllResult> {
  if (!text) return { newText: text, ocrCount: 0, replacedCount: 0, failedCount: 0 }

  // 1. 收集所有公式 markdown image（按 url 去重）
  const urlSet = new Set<string>()
  for (const m of text.matchAll(MARKDOWN_IMAGE_RE)) {
    if (isFormulaImage(m[1], m[2])) urlSet.add(m[2])
  }
  if (urlSet.size === 0) return { newText: text, ocrCount: 0, replacedCount: 0, failedCount: 0 }

  // 2. 并发 OCR
  const urls = Array.from(urlSet)
  const cache = new Map<string, string>()
  let failed = 0
  await mapLimit(urls, OCR_CONCURRENCY, async (url) => {
    if (abortSignal?.aborted) return
    const localPath = urlToLocalPath(url)
    if (!fs.existsSync(localPath)) { failed++; return }
    try {
      const buf = fs.readFileSync(localPath)
      const mime = localPath.toLowerCase().endsWith('.jpg') || localPath.toLowerCase().endsWith('.jpeg') ? 'image/jpeg' : 'image/png'
      const ocrText = await ocrSingleImage(buf, mime)
      if (ocrText) cache.set(url, ocrText)
      else failed++
    } catch (e) {
      failed++
      logger.warn(`[formula-ocr] 读取/OCR 失败 ${url}: ${e instanceof Error ? e.message : String(e)}`)
    }
  })

  // 3. 全文替换
  let replacedCount = 0
  const newText = text
    .replace(MARKDOWN_IMAGE_RE, (full, alt, url) => {
      if (!isFormulaImage(alt, url)) return full
      const ocr = cache.get(url)
      if (!ocr) return full
      replacedCount++
      return ` ${ocr} `
    })
    // 清掉多余空格
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([，。；：、？！）)])/g, '$1')

  return { newText, ocrCount: cache.size, replacedCount, failedCount: failed }
}
