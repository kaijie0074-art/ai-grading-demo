/**
 * DOCX / PDF 文档抽取（含图片 + MathType 公式占位）
 *
 * 用于客观题导入、备课等需要保留试卷里图片和公式的场景。
 *
 * extractDocxWithMedia(buffer, dirPrefix):
 *   - 用纯 JS（fflate）解 zip，遍历 document.xml 段落
 *   - 文本片段直接 append；遇到 <v:imagedata> / <wp:inline><a:blip>：
 *     * .wmf  → [公式N] 占位符（同 baseName 复用编号）
 *     * .png/.jpg/.jpeg → 保存到 public/uploads/{dirPrefix}_{ts}/images，文本插 [图片N] 占位符
 *   - 过滤装饰 banner（宽高比 > 5 或极小尺寸）
 *
 * extractTextFromPDF(data):
 *   - 走 pdf-parse 抽纯文本，PDF 目前不抽图片
 *
 * 调用方拿到 rawText 后通常还要：
 *   1) 如果有 [公式N] 占位符，调 inferEquationsInText() 让 AI 把公式还原回普通文本
 *   2) 把 [图片N] 替换成 markdown 图片语法 ![alt](url) 让 question_text 自包含
 *
 * 这是全系统唯一的 PDF/DOCX 抽取实现；exam-imports / import-document 两个路由都从这里 import。
 *
 * DOCX 解 zip 走纯 JS（fflate），WMF→PNG 仍 shell-out 到 LibreOffice headless
 * （soffice 是当前最稳的 WMF 渲染器；纯 JS 的 wmf 包要求原生 Canvas，不可靠）。
 */

import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { unzipSync, strFromU8 } from 'fflate'
import { getImageSize, isDecorativeBanner } from './image-size'
import { logger } from './logger'

const execFileAsync = promisify(execFile)

/** 单 DOCX WMF 公式数硬上限：默认无上限（用户偏好）。
 *  生产部署如需限制，通过 DOCX_MAX_WMF_FORMULAS 环境变量设置正整数；
 *  设为 0 / 负数 / 不设 = 无上限（Infinity）。 */
export const MAX_WMF_FORMULAS: number = (() => {
  const v = parseInt(process.env.DOCX_MAX_WMF_FORMULAS || '0')
  return Number.isFinite(v) && v > 0 ? v : Number.POSITIVE_INFINITY
})()

/** 整体 DOCX 抽取超时——按公式数动态算 + 兜底 30 分钟。
 *  用户偏好"宁可慢、不能超时"，所以基本不限制，只设兜底防 LibreOffice 真卡死：
 *    - baseline 60s + 每公式 1.0s（按并发 4 优化后实测）
 *    - 下限 300s（小 docx 也给 5 分钟，绝不卡半路）
 *    - 上限 30 分钟（兜底，正常永远不触发；某次 soffice 真死锁时把请求结束）
 *
 *  注：单次 soffice 调用还有 30s 子超时（convertWmfToPng 内），所以即便整体超时再宽，
 *  单个公式卡死也会被 SIGTERM 拦下，不会拖累其他公式。 */
const EXTRACT_TIMEOUT_FLOOR_MS = 300_000
const EXTRACT_TIMEOUT_CEILING_MS = 30 * 60_000
const EXTRACT_TIMEOUT_BASELINE_MS = 60_000
const EXTRACT_TIMEOUT_PER_FORMULA_MS = 1000
function computeExtractTimeout(formulaCount: number): number {
  return Math.min(
    EXTRACT_TIMEOUT_CEILING_MS,
    Math.max(
      EXTRACT_TIMEOUT_FLOOR_MS,
      EXTRACT_TIMEOUT_BASELINE_MS + Math.max(0, formulaCount) * EXTRACT_TIMEOUT_PER_FORMULA_MS,
    ),
  )
}

/** WMF → PNG 的并发上限：默认 4。
 *  历史：旧版默认 1（串行），原因是 macOS LibreOffice 共享一个 user-installation lock，
 *  并发跑会互相挤掉失败率 ~50%。
 *
 *  现已修复：convertWmfToPng 给每次调用都用**独立的 --env:UserInstallation profile**
 *  （在该次调用的 tmpDir 内创建一次性 profile），彻底避开 lock 冲突。所以现在可以放心并发。
 *
 *  实测：130 公式 docx 从串行 ~85s 降到并发 4 ~30-40s。可通过 DOCX_WMF_CONCURRENCY 调整。 */
const WMF_CONCURRENCY = Math.max(1, parseInt(process.env.DOCX_WMF_CONCURRENCY || '4'))

export interface DocxExtractResult {
  rawText: string
  imagesBaseUrl: string | null
  imgExtMap: Record<number, string>
  /** 公式 N → 转换出的 png 文件名（"eq_N.png"）。转换失败的不在 map 里，对应 [公式N] 占位符保留 */
  eqMap: Record<number, string>
  /** 解析过程中产生的可向用户展示的提示（如 soffice 缺失、公式部分失败）。前端可在结果页显示。 */
  warnings: string[]
}

/** 解析 soffice 可执行文件路径：枚举常见安装位置，找到即返回；找不到返回 null。
 *  历史上用 `execFileSync('which', ['soffice'])`，但子进程 spawn 在 Node 冷启动时
 *  会阻塞主线程几十毫秒，影响首个上传请求的 TTFB。改为纯 fs.existsSync 同步枚举：
 *    - macOS 用 brew / cask 安装的两个常见位置；
 *    - Linux 包管理器默认装到 /usr/bin 或 /usr/local/bin；
 *  顺序按"开发机最常见 → 容器/服务器常见"排，命中即返回。 */
const SOFFICE_CANDIDATE_PATHS = [
  '/opt/homebrew/bin/soffice',                                // macOS Apple Silicon brew
  '/usr/local/bin/soffice',                                   // macOS Intel brew / Linux 自编译
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',    // macOS cask
  '/usr/bin/soffice',                                         // Linux 包管理器
]
let _sofficePathCache: string | null | undefined
function resolveSofficePath(): string | null {
  if (_sofficePathCache !== undefined) return _sofficePathCache
  for (const candidate of SOFFICE_CANDIDATE_PATHS) {
    if (fs.existsSync(candidate)) { _sofficePathCache = candidate; return candidate }
  }
  _sofficePathCache = null
  return null
}

/** soffice 缺失告警去重：每次进程只 logger.error 一次，避免日志刷屏。 */
let _sofficeMissingWarned = false

/** ImageMagick 路径解析：用于 WMF→PNG 后裁掉外围空白。
 *  LibreOffice headless 把 .wmf 渲染为 PNG 时输出整页 A4 (794×1123) 像素的画布，
 *  公式只占画布中央一小块；前端 max-h-1.8em 缩放后实际公式仅几个 px，肉眼几乎不可见。
 *  trim 之后 PNG 等于公式 boundingbox，前端缩放才有意义。
 *  magick 7.x 走 /opt/homebrew/bin/magick；6.x 走 convert（语法一致）。 */
const MAGICK_CANDIDATE_PATHS = [
  '/opt/homebrew/bin/magick',                                 // macOS Apple Silicon brew (IM 7.x)
  '/usr/local/bin/magick',                                    // macOS Intel brew / Linux 自编译 (IM 7.x)
  '/opt/homebrew/bin/convert',                                // macOS Apple Silicon brew (IM 6.x)
  '/usr/local/bin/convert',                                   // macOS Intel brew (IM 6.x)
  '/usr/bin/convert',                                         // Linux 包管理器
]
let _magickPathCache: string | null | undefined
function resolveMagickPath(): string | null {
  if (_magickPathCache !== undefined) return _magickPathCache
  for (const candidate of MAGICK_CANDIDATE_PATHS) {
    if (fs.existsSync(candidate)) { _magickPathCache = candidate; return candidate }
  }
  _magickPathCache = null
  return null
}

let _magickMissingWarned = false

/** 把 <m:t> 节点里的文字按出现顺序拼接（OOXML Math 的"原子文本节点"）。 */
function oMathInnerText(xml: string): string {
  const out: string[] = []
  const re = /<m:t[^>]*>([^<]*)<\/m:t>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null) out.push(m[1])
  return out.join('')
}

/**
 * 把一个 <m:oMath>...</m:oMath> 块转成 plain text，保留最常见的结构语义：
 *   - 分式 <m:f><m:num>1</m:num><m:den>2</m:den></m:f>     → (1)/(2)
 *   - 上标 <m:sSup><m:e>x</m:e><m:sup>2</m:sup></m:sSup>    → x^(2)
 *   - 下标 <m:sSub><m:e>a</m:e><m:sub>n</m:sub></m:sSub>    → a_(n)
 *   - 根式 <m:rad><m:e>x</m:e></m:rad>                      → √(x)
 *   - 其余结构（m:nary 求和 / m:func 函数 / m:limLow 等）按 <m:t> 顺序裸拼
 *
 * 不追求 LaTeX 级别精度——目标是让 AI 看到"n、1080°、(n-2)×180°"这些字符而不是空白，
 * AI 自己能从上下文还原数学语义；细节渲染让前端 KaTeX 或后续公式图承担。
 */
function oMathToText(omathXml: string): string {
  let s = omathXml
    // 分式（先于 sSup/sSub，避免 num/den 内的字符被外层规则误吞）
    .replace(/<m:f[\s>][\s\S]*?<m:num[\s>]([\s\S]*?)<\/m:num>[\s\S]*?<m:den[\s>]([\s\S]*?)<\/m:den>[\s\S]*?<\/m:f>/g,
      (_, num: string, den: string) => `(${oMathInnerText(num)})/(${oMathInnerText(den)})`)
    // 上标
    .replace(/<m:sSup[\s>][\s\S]*?<m:e[\s>]([\s\S]*?)<\/m:e>[\s\S]*?<m:sup[\s>]([\s\S]*?)<\/m:sup>[\s\S]*?<\/m:sSup>/g,
      (_, base: string, sup: string) => `${oMathInnerText(base)}^(${oMathInnerText(sup)})`)
    // 下标
    .replace(/<m:sSub[\s>][\s\S]*?<m:e[\s>]([\s\S]*?)<\/m:e>[\s\S]*?<m:sub[\s>]([\s\S]*?)<\/m:sub>[\s\S]*?<\/m:sSub>/g,
      (_, base: string, sub: string) => `${oMathInnerText(base)}_(${oMathInnerText(sub)})`)
    // 根式
    .replace(/<m:rad[\s>][\s\S]*?<m:e[\s>]([\s\S]*?)<\/m:e>[\s\S]*?<\/m:rad>/g,
      (_, base: string) => `√(${oMathInnerText(base)})`)
  // 已识别结构的 replace 已把它们变成纯文本片段（"(1)/(x+1)"、"x^(2)" 等）；
  // 剩余未识别结构里仍有 <m:t>，把这些节点的文本内容保留，再剥掉所有残余 XML 标签。
  return s
    .replace(/<m:t[^>]*>([^<]*)<\/m:t>/g, '$1')
    .replace(/<[^>]+>/g, '')
}

/** XML 转义（写回 <w:t> 时用），防止 oMath 抽出的内容含 < > & 破坏后续 regex。 */
function escapeXmlText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * 在解析 <w:p> 之前，把段落里嵌入的 <m:oMath>...</m:oMath> 块"扁平化"成普通 <w:r><w:t>...</w:t></w:r>。
 * 这样后续按 <w:r> 分 run + 按 <w:t> 取文本的代码路径无须改动，公式内容会以纯文本的形式插在题干正确位置上。
 *
 * 修复用例：用户上传含 OOXML Math 公式的 docx（"如果一个 [n] 边形的内角和为 [1080°]"），
 * 在 docx-media.ts 旧版本里这些 m:oMath 节点完全被忽略，导致 AI 看到的题干是"如果一个 边形的内角和为"，
 * 被迫把空白位置填成 [公式] 占位符 → 前端渲染成橙色 "公式" chip。
 */
function flattenOMath(paraXml: string): string {
  return paraXml.replace(/<m:oMath[\s>][\s\S]*?<\/m:oMath>/g, (block) => {
    const text = oMathToText(block).trim()
    return text ? `<w:r><w:t>${escapeXmlText(text)}</w:t></w:r>` : ''
  })
}

/** in-place trim：用 ImageMagick 把 PNG 的外围空白裁掉。失败/缺工具时静默跳过，
 *  保留原 PNG（前端仍能看到整页图，只是公式很小）——不影响主流程上传成功。 */
async function trimPngInPlace(pngPath: string, abortSignal?: AbortSignal): Promise<void> {
  const magick = resolveMagickPath()
  if (!magick) {
    if (!_magickMissingWarned) {
      _magickMissingWarned = true
      logger.error('[docx-media] ImageMagick 未找到：WMF→PNG 后无法自动 trim 整页空白，公式在前端会缩成细横线几乎不可见。请安装 ImageMagick（macOS: brew install imagemagick；Debian: apt-get install imagemagick）。')
    }
    return
  }
  try {
    // `<magick|convert> INPUT -trim +repage OUTPUT`：-trim 按四角颜色裁外围同色边，+repage 重置 canvas 偏移
    await execFileAsync(magick, [pngPath, '-trim', '+repage', pngPath], { timeout: 10_000, signal: abortSignal })
  } catch (err) {
    logger.warn(`[docx-media] PNG trim failed (${pngPath}): ${err instanceof Error ? err.message : String(err)}`)
  }
}

/**
 * 把 MathType .wmf 转成 .png（异步写到 outPath）。
 *
 * 走 LibreOffice headless：`soffice --headless --convert-to png --outdir <tmp> <input.wmf>`
 * 单次转换 30s 超时（soffice 偶发卡死，避免拖死整个上传请求）。
 * 用 execFile + promisify，**不阻塞 Node 主线程**（原 execFileSync 会让单上传请求把
 * 整个 Next.js 进程串行起来，导致并发请求互相等待）。
 *
 * 任何异常都 catch + log，返回 false 让调用方降级为 [公式N] 占位符。
 */
/** 持久化的 LibreOffice user-installation profile 目录池（按 worker idx 复用）。
 *  历史：每次 soffice 调用都新建一次性 profile，profile init 需要 ~3s，
 *  130 公式调用 × 3s = 390s 启动开销纯浪费。改成 4 个 worker × 4 个固定 profile，
 *  每个 profile 只在第一次启动时 init，后续秒级——把启动开销从 N 次降到 4 次。 */
const PROFILE_POOL_DIR = path.join(os.tmpdir(), 'docx-media-lo-profiles')
function getWorkerProfileUri(workerIdx: number): string {
  if (!fs.existsSync(PROFILE_POOL_DIR)) fs.mkdirSync(PROFILE_POOL_DIR, { recursive: true })
  const profilePath = path.join(PROFILE_POOL_DIR, `worker-${workerIdx}`)
  // file:/// 三斜杠后跟绝对路径
  return `file://${profilePath}`
}

async function convertWmfToPng(wmfData: Uint8Array, outPath: string, abortSignal?: AbortSignal, srcExt: 'wmf' | 'emf' = 'wmf', workerIdx = 0): Promise<boolean> {
  const soffice = resolveSofficePath()
  if (!soffice) {
    // 模块级 flag：只告警一次，但 level 升级到 ERROR（生产运维一定要看到）
    if (!_sofficeMissingWarned) {
      _sofficeMissingWarned = true
      logger.error('[docx-media] soffice 未找到：DOCX 内 MathType 公式（.wmf/.emf）将无法渲染为图片，仅显示 [公式N] 占位。请安装 LibreOffice 并确保 PATH 中能找到 soffice。')
    }
    return false
  }

  // 进入函数即检查上层 abort（避免无谓地建临时目录）
  if (abortSignal?.aborted) return false

  // soffice 通过文件后缀判断输入格式，必须用源文件真实扩展名写入临时文件。
  const tmpDir = path.join(os.tmpdir(), `${srcExt}-${crypto.randomUUID()}`)
  const inputPath = path.join(tmpDir, `in.${srcExt}`)
  try {
    fs.mkdirSync(tmpDir, { recursive: true })
    fs.writeFileSync(inputPath, wmfData)
    // 关键加速：用按 worker idx 固定复用的 user-installation profile（PROFILE_POOL_DIR/worker-N）。
    // 每个 profile 只在第一次启动时 init（~3s），后续调用秒级；4 worker × 4 profile 并发不抢 lock。
    const userProfileUri = getWorkerProfileUri(workerIdx)
    // signal 透传给 execFile：上层整体超时触发 controller.abort() 时，
    // Node 会给 in-flight 子进程发 SIGTERM，确保 soffice 不会残留几分钟。
    await execFileAsync(soffice, ['--headless', `-env:UserInstallation=${userProfileUri}`, '--convert-to', 'png', '--outdir', tmpDir, inputPath], {
      timeout: 30_000,
      // 把 stdout/stderr 收掉，避免 soffice 在管道被关时 SIGPIPE
      maxBuffer: 4 * 1024 * 1024,
      signal: abortSignal,
    })
    const producedPng = path.join(tmpDir, 'in.png')
    if (!fs.existsSync(producedPng)) {
      logger.warn(`[docx-media] soffice ran but produced no PNG for ${inputPath}`)
      return false
    }
    fs.copyFileSync(producedPng, outPath)
    // soffice 输出的是整页 A4 (~794×1123) 画布，公式只占中央一小块；
    // 不 trim 的话前端 max-h-1.8em 缩放后公式只剩几个 px，肉眼看着是一根细横线。
    await trimPngInPlace(outPath, abortSignal)
    return true
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    logger.warn(`[docx-media] WMF→PNG conversion failed: ${msg}`)
    return false
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

/** 极简并发池：对 tasks 数组逐个调用 runner，最多同时跑 limit 个。
 *  runner 接收 (task, workerIdx)——workerIdx ∈ [0, limit) 固定不变，
 *  调用方可以借此把固定资源（如 LibreOffice user-profile 目录）跟 worker 绑定，避免反复 init。
 *  仅用于 WMF→PNG 这种"批量副作用任务"。避免引入新依赖（如 p-limit）。 */
async function runWithLimit<T>(tasks: T[], limit: number, runner: (task: T, workerIdx: number) => Promise<void>): Promise<void> {
  if (tasks.length === 0) return
  let idx = 0
  const n = Math.min(limit, tasks.length)
  await Promise.all(
    Array.from({ length: n }, async (_, workerIdx) => {
      for (;;) {
        const i = idx++
        if (i >= tasks.length) return
        try { await runner(tasks[i], workerIdx) } catch { /* runner 自己已 catch，这里兜底 */ }
      }
    }),
  )
}

/** 把一个 Promise 包上整体超时；超时时调用 abortFn 通知正在跑的子任务（soffice 子进程）立即终止。
 *  这是关键：仅 race 一个定时器 reject 主 Promise 不够——已派发的 soffice 子进程会继续跑到自己 30s 超时，
 *  极端情况下 200 个公式一字排开，残留进程会占着 LibreOffice user-installation lock 几分钟，
 *  导致下一个 DOCX 上传全部失败。所以这里 race 完之后必须 abort 一次，让所有 in-flight execFile 收到 SIGTERM。 */
function withOverallTimeout<R>(p: Promise<R>, ms: number, label: string, abortFn?: () => void): Promise<R> {
  let to: NodeJS.Timeout | null = null
  const timeoutP = new Promise<R>((_, reject) => {
    to = setTimeout(() => {
      // 先 abort 让子进程开始清理，再 reject 主 Promise
      try { abortFn?.() } catch { /* ignore */ }
      reject(new Error(`${label} 整体超时（${Math.round(ms / 1000)}s），已放弃；如果是含大量公式的复杂 DOCX，请减小文件或拆分上传`))
    }, ms)
  })
  return Promise.race([p, timeoutP]).finally(() => { if (to) clearTimeout(to) })
}

export async function extractDocxWithMedia(buffer: Buffer, dirPrefix: string): Promise<DocxExtractResult> {
  // 先快速估算公式数（zip 解析 + 扫 rels；几十 ms），用来按需算超时——
  // 大 docx 不会被固定 180s 一刀切。失败时退化为 0 估算 → 走 floor 180s。
  let estimatedFormulaCount = 0
  try {
    const entries = unzipSync(new Uint8Array(buffer))
    const relsEntry = entries['word/_rels/document.xml.rels']
    const relsXml = relsEntry ? strFromU8(relsEntry) : ''
    estimatedFormulaCount = (relsXml.match(/Target="[^"]*\.wmf"/gi) || []).length
  } catch {
    /* zip 损坏 / 非 docx 在 inner 里降级走 mammoth；这里用 0 估算即可 */
  }
  const timeoutMs = computeExtractTimeout(estimatedFormulaCount)
  if (estimatedFormulaCount > 200) {
    logger.warn(`[docx-media] 大文档：估算 ${estimatedFormulaCount} 个 WMF 公式，预计耗时 ~${Math.round(timeoutMs / 1000)}s（动态超时已自适应）`)
  }

  // 顶层 AbortController：整体超时时 abort，串联到所有 soffice 子进程的 execFile signal。
  // 正常结束（不论成功或内部抛错）也会在 finally 里 abort 一次——此时无 in-flight 子进程，是 no-op。
  const controller = new AbortController()
  try {
    return await withOverallTimeout(
      extractDocxWithMediaInner(buffer, dirPrefix, controller.signal),
      timeoutMs,
      'DOCX 解析',
      () => controller.abort(),
    )
  } finally {
    // 清理：让任何尚未完成的子进程也收到 abort（虽然此时主流程已结束，理论上无残留）
    if (!controller.signal.aborted) controller.abort()
  }
}

async function extractDocxWithMediaInner(buffer: Buffer, dirPrefix: string, abortSignal: AbortSignal): Promise<DocxExtractResult> {
  const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
  if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true })
  const timestamp = Date.now()
  const warnings: string[] = []

  // 纯 JS 解 zip（DOCX 本质是 zip）。失败 / 缺 document.xml 时降级走 mammoth。
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(new Uint8Array(buffer))
  } catch {
    const mammoth = await import('mammoth')
    const r = await mammoth.extractRawText({ buffer })
    return { rawText: r.value, imagesBaseUrl: null, imgExtMap: {}, eqMap: {}, warnings }
  }

  const docXmlEntry = entries['word/document.xml']
  if (!docXmlEntry) {
    const mammoth = await import('mammoth')
    const r = await mammoth.extractRawText({ buffer })
    return { rawText: r.value, imagesBaseUrl: null, imgExtMap: {}, eqMap: {}, warnings }
  }

  const docXml = strFromU8(docXmlEntry)
  const relsEntry = entries['word/_rels/document.xml.rels']
  const relsXml = relsEntry ? strFromU8(relsEntry) : ''

  // 早期估算 WMF 公式数（用于触发 env override 设定的硬上限 + 大文档 warn）。
  // 默认 MAX_WMF_FORMULAS=Infinity 时永不触发；只有部署方通过 DOCX_MAX_WMF_FORMULAS 主动限制才有效。
  const wmfRelsCount = (relsXml.match(/Target="[^"]*\.wmf"/gi) || []).length
  if (Number.isFinite(MAX_WMF_FORMULAS) && wmfRelsCount > MAX_WMF_FORMULAS) {
    throw new Error(`公式数量超出本地处理上限：检测到 ${wmfRelsCount} 个公式（上限 ${MAX_WMF_FORMULAS}）。请把试卷拆成多个文档分批上传，或联系管理员取消 DOCX_MAX_WMF_FORMULAS 设置。`)
  }

  // word/media/* 媒体文件（图片 / WMF 公式）。key 用 baseName 方便按 target 查。
  const mediaFiles: Record<string, Uint8Array> = {}
  for (const [name, data] of Object.entries(entries)) {
    if (name.startsWith('word/media/')) {
      const base = name.split('/').pop()
      if (base) mediaFiles[base] = data
    }
  }

  const relsMap: Record<string, string> = {}
  const relsRegex = /Id="([^"]*)"[^>]*Target="([^"]*)"/g
  let relMatch: RegExpExecArray | null
  while ((relMatch = relsRegex.exec(relsXml)) !== null) relsMap[relMatch[1]] = relMatch[2]

  const imgDir = path.join(uploadsDir, `${dirPrefix}_${timestamp}`, 'images')
  let imgDirCreated = false
  let eqCounter = 0
  let imgCounter = 0
  const eqSeen: Record<string, number> = {}
  const imgExtMap: Record<number, string> = {}
  const eqMap: Record<number, string> = {}

  const ensureImgDir = () => {
    if (!imgDirCreated) { fs.mkdirSync(imgDir, { recursive: true }); imgDirCreated = true }
  }

  // 收集所有待转换 WMF/EMF 任务：先在主流程把占位符写好（同 baseName 复用编号），
  // 真正的 PNG 转换放到下面用并发池一次性跑完，避免 129 个同步 execFileSync 串行阻塞。
  const wmfTasks: { wmfData: Uint8Array; outPath: string; id: number; ext: 'wmf' | 'emf' }[] = []

  const paragraphs = docXml.split(/<w:p[ >]/)
  const textLines: string[] = []

  for (const rawPara of paragraphs.slice(1)) {
    // 关键修复（2026-05-24）：先把段落里嵌入的 <m:oMath> OOXML Math 节点扁平化成 <w:t> 文本节点，
    // 否则后续按 <w:r>/<w:t> 切分会完全跳过这些公式内容，AI 收到残缺题干会被迫填 [公式] 占位。
    const para = flattenOMath(rawPara)
    const paraParts: string[] = []
    const runs = para.split(/<w:r[ >]/)
    for (const run of runs.slice(1)) {
      const textRegex = /<w:t[^>]*>([^<]*)<\/w:t>/g
      let tm: RegExpExecArray | null
      while ((tm = textRegex.exec(run)) !== null) paraParts.push(tm[1])

      const handleMedia = (target: string) => {
        const baseName = target.split('/').pop() || ''
        const lower = target.toLowerCase()
        // .wmf 是 MathType 旧版；.emf 是 Word 2007+ 默认 metafile 格式（公式 / 图形）。
        // 两种都走同一条 LibreOffice → PNG → trim 链路，统一占位符 [公式N]。
        if (lower.endsWith('.wmf') || lower.endsWith('.emf')) {
          // MathType 公式：仅排好编号 + 写好占位符，PNG 转换排队到 wmfTasks 里
          let id = eqSeen[baseName]
          if (!id) {
            eqCounter++
            id = eqCounter
            eqSeen[baseName] = id
            const wmfData = mediaFiles[baseName]
            if (wmfData) {
              ensureImgDir()
              const outPath = path.join(imgDir, `eq_${id}.png`)
              const ext: 'wmf' | 'emf' = lower.endsWith('.emf') ? 'emf' : 'wmf'
              wmfTasks.push({ wmfData, outPath, id, ext })
            }
          }
          paraParts.push(`[公式${id}]`)
        } else if (lower.endsWith('.png') || lower.endsWith('.jpg') || lower.endsWith('.jpeg')) {
          const imgData = mediaFiles[baseName]
          if (!imgData) return

          // 先落盘到目标路径，再用 getImageSize 读尺寸过滤装饰 banner
          // （宽高比 > 5 或极小尺寸）——是 banner 就删掉、不计数。
          ensureImgDir()
          const ext = (baseName.split('.').pop() || 'png').toLowerCase()
          const candidateNum = imgCounter + 1
          const destPath = path.join(imgDir, `img_${candidateNum}.${ext}`)
          fs.writeFileSync(destPath, imgData)

          const size = getImageSize(destPath)
          if (isDecorativeBanner(size)) {
            try { fs.unlinkSync(destPath) } catch { /* ignore */ }
            return
          }

          imgCounter = candidateNum
          imgExtMap[imgCounter] = ext
          paraParts.push(`[图片${imgCounter}]`)
        }
      }

      const imagedataMatch = run.match(/<v:imagedata[^>]*r:id="([^"]*)"[^>]*\/?>/)
      if (imagedataMatch) {
        const target = relsMap[imagedataMatch[1]] || ''
        if (target) handleMedia(target)
      }
      if (run.includes('<wp:inline') || run.includes('<wp:anchor')) {
        const blipMatch = run.match(/<a:blip[^>]*r:embed="([^"]*)"[^>]*\/?>/)
        if (blipMatch) {
          const target = relsMap[blipMatch[1]] || ''
          if (target) handleMedia(target)
        }
      }
    }
    const line = paraParts.join('').trim()
    if (line) textLines.push(line)
  }

  // 二次防护：仅在 env override 设定了硬上限时触发（默认 Infinity 永不触发）
  if (Number.isFinite(MAX_WMF_FORMULAS) && wmfTasks.length > MAX_WMF_FORMULAS) {
    throw new Error(`公式数量超出本地处理上限：${wmfTasks.length} 个（上限 ${MAX_WMF_FORMULAS}）。请把试卷拆成多个文档分批上传，或联系管理员取消 DOCX_MAX_WMF_FORMULAS 设置。`)
  }

  // 批量并发转换 WMF→PNG（默认并发 2），不阻塞 Node 主线程。
  // 单次失败不影响其他公式；最终成功的填进 eqMap，失败的留 [公式N] 占位符（前端渲染成灰 chip）。
  //
  // 重试策略：多个 soffice headless 实例并行跑时会偶发冲突（LibreOffice user-installation lock），
  // 第一遍并发跑完后，对失败项串行重试一次——通常能把成功率从 ~50% 拉回 100%，整体仍比纯串行快近一倍。
  if (wmfTasks.length > 0) {
    if (!resolveSofficePath()) {
      warnings.push('公式渲染未启用：服务器未安装 LibreOffice，公式会显示为占位符，请联系管理员安装。')
    }
    await runWithLimit(wmfTasks, WMF_CONCURRENCY, async (task, workerIdx) => {
      const ok = await convertWmfToPng(task.wmfData, task.outPath, abortSignal, task.ext, workerIdx)
      if (ok) eqMap[task.id] = 'png'
    })
    // 失败项串行多轮重试（每轮间 sleep，给 LibreOffice user-installation lock 释放时间）
    // 实测旧版只重试 1 次仍有 ~20% 失败率（一份 130 公式 docx 漏掉 30 张）；
    // 改成最多 3 轮重试 + 每轮间 500ms sleep，把整体失败率压到接近 0。
    // 若整体已 abort，则跳过——避免在超时后继续派发新 soffice
    for (let retryRound = 1; retryRound <= 3; retryRound++) {
      const failedTasks = wmfTasks.filter(t => !eqMap[t.id])
      if (failedTasks.length === 0) break
      if (abortSignal.aborted || !resolveSofficePath()) break
      logger.info(`[docx-media] 重试轮次 ${retryRound}：${failedTasks.length}/${wmfTasks.length} 个公式失败，串行重试`)
      for (const task of failedTasks) {
        if (abortSignal.aborted) break
        // 串行重试用 worker 0 的 profile（已 init，秒级启动）
        const ok = await convertWmfToPng(task.wmfData, task.outPath, abortSignal, task.ext, 0)
        if (ok) eqMap[task.id] = 'png'
      }
      // 下一轮重试前 sleep 500ms，给 LibreOffice user-installation lock 释放时间
      if (retryRound < 3) await new Promise(r => setTimeout(r, 500))
    }
    const finalFailed = wmfTasks.length - Object.keys(eqMap).length
    if (finalFailed > 0 && resolveSofficePath()) {
      warnings.push(`${finalFailed}/${wmfTasks.length} 个公式渲染失败，对应位置会显示占位符。`)
    }
  }

  const rawText = textLines.join('\n')
  const imagesBaseUrl = imgDirCreated ? `/uploads/${dirPrefix}_${timestamp}/images` : null

  // 纯 JS 解 zip，全程在内存里完成，无临时文件 / 解压目录需要清理。

  return { rawText, imagesBaseUrl, imgExtMap, eqMap, warnings }
}

export async function extractTextFromPDF(data: Uint8Array): Promise<string> {
  const { PDFParse } = await import('pdf-parse')
  const parser = new PDFParse({ data, verbosity: 0 })
  const result = await parser.getText()
  await parser.destroy()
  return result.pages.map((p: { text: string }) => p.text).join('\n')
}

/**
 * 把 rawText 里的 [图片N] / [公式N] 占位符替换为 markdown 图片语法
 *
 * [图片N] → ![图N](url/img_N.ext)   — 几何示意图（大尺寸块级）
 * [公式N] → ![公式](url/eq_N.png)   — MathType 公式（小尺寸行内，QuestionText 根据 alt 判断）
 *
 * 公式转换失败时（eqMap 里没有）保留 [公式N] 占位符，前端渲染成灰色 chip。
 */
export function inlineImagePlaceholders(
  rawText: string,
  imagesBaseUrl: string | null,
  imgExtMap: Record<number, string>,
  eqMap: Record<number, string> = {}
): string {
  if (!imagesBaseUrl) return rawText
  let out = rawText.replace(/\[图片(\d+)\]/g, (_, n) => {
    const ext = imgExtMap[Number(n)] || 'png'
    return `![图${n}](${imagesBaseUrl}/img_${n}.${ext})`
  })
  out = out.replace(/\[公式(\d+)\]/g, (_, n) => {
    if (!eqMap[Number(n)]) return `[公式${n}]` // 转换失败保留占位符
    return `![公式](${imagesBaseUrl}/eq_${n}.png)`
  })
  return out
}
