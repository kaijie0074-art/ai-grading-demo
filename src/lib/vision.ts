/**
 * 图片识别（vision）通用调用。
 *
 * 复用答题卡扫描的 vision 模型配置（ANTHROPIC_VISION_MODEL / ANTHROPIC_VISION_BASE_URL），
 * 让"上传图片"也能像 PDF/DOCX 一样被解析。
 *
 * 两种用法：
 *  - extractTextFromImage：纯转写（公式转人类可读纯文本）。
 *  - transcribeImageWithFigures：转写 + 识别配图，用 sharp 把配图裁下来内联回题干。
 */
import fs from 'fs'
import path from 'path'
import sharp from 'sharp'
import { getOpenAIClient } from './ai-client'
import { logger } from './logger'

function visionConfig(): { baseURL: string; model: string } {
  const baseURL =
    process.env.ANTHROPIC_VISION_BASE_URL ||
    (process.env.ANTHROPIC_BASE_URL || '').replace(/\/anthropic\/?$/, '') ||
    ''
  const model = process.env.ANTHROPIC_VISION_MODEL || process.env.ANTHROPIC_MODEL || 'gpt-4o'
  return { baseURL, model }
}

/** 通用 vision 文本调用：传入提示词 + 图片，返回模型输出的纯文本。 */
export async function callVisionText(
  prompt: string,
  imageBase64: string,
  mimeType: string,
  maxTokens = 8000,
): Promise<string> {
  const { baseURL, model } = visionConfig()
  const openai = await getOpenAIClient({ baseURL })
  const completion = await openai.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: '你是严谨的文档识别助手，只做逐字转写，不做解答、不做翻译。' },
      {
        role: 'user',
        content: [
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } } as any,
          { type: 'text', text: prompt },
        ],
      },
    ],
    temperature: 0,
    max_tokens: maxTokens,
  })
  const content = completion.choices[0]?.message?.content
  if (!content || !content.trim()) {
    throw new Error('图片识别失败：AI 返回内容为空，请换一张更清晰的图片重试')
  }
  return content.trim()
}

/**
 * 自定义 system 的 vision 调用——用于 OCR 短公式（单字母 / 几个数字）这种
 * 公共 system "只做逐字转写" 会让 AI 拒绝输出的场景。
 *
 * 与 callVisionText 区别：
 *   - 调用方传入自定义 system message
 *   - 空内容不抛错——返回空字符串让调用方决定（OCR 流程会保留原占位符）
 */
export async function callVisionWithSystem(
  systemMsg: string,
  prompt: string,
  imageBase64: string,
  mimeType: string,
  maxTokens = 200,
): Promise<string> {
  const { baseURL, model } = visionConfig()
  const openai = await getOpenAIClient({ baseURL })
  const completion = await openai.chat.completions.create({
    model,
    messages: [
      { role: 'system', content: systemMsg },
      {
        role: 'user',
        content: [
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } } as any,
          { type: 'text', text: prompt },
        ],
      },
    ],
    temperature: 0,
    max_tokens: maxTokens,
  })
  return (completion.choices[0]?.message?.content || '').trim()
}

/**
 * 把残留的 LaTeX 标记转成人类可读的纯文本数学。
 * vision 模型有时仍会吐 \boldsymbol{}、\dfrac{}{} 等，统一在此兜底清理。
 */
/**
 * 只剥离数学定界符（$ $$ \( \) \[ \]），保留定界符内部的全部内容。
 * 不动花括号、不动 \xxx 命令——适用于「已是结构化/可读文本，只想去掉定界符」的场景
 * （如备课结构化结果入库前兜底）。需要把 LaTeX 命令也转成可读文本时用 latexToReadable。
 */
export function stripMathDelimiters(input: string): string {
  if (!input) return input
  return input
    // 去掉 $ / $$ 数学定界符
    .replace(/\$\$?/g, '')
    // 去掉 \( \) \[ \] 行内 / 行间数学定界符——vision 模型常把单个变量写成 \( a \)，
    // 只剥定界符、保留里面的内容；连带吃掉定界符内侧紧贴的空格，
    // 避免留下「长为 a ，宽」这种多余空格（用 [ \t] 而非 \s，不吃换行）
    .replace(/\\[(\[][ \t]*/g, '')
    .replace(/[ \t]*\\[)\]]/g, '')
}

export function latexToReadable(input: string): string {
  if (!input) return input
  // 先剥掉数学定界符（$ $$ \( \) \[ \]）
  let t = stripMathDelimiters(input)
  // 多跑几遍以剥掉嵌套（如 \boldsymbol{\dfrac{1}{x}}）
  for (let i = 0; i < 4; i++) {
    // 分数 \dfrac{a}{b} / \frac{a}{b} → (a)/(b)
    t = t.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '($1)/($2)')
    // 根号 \sqrt{x} → √(x)
    t = t.replace(/\\sqrt\s*\{([^{}]*)\}/g, '√($1)')
    // 纯样式包裹 \boldsymbol{X} \mathbf{X} 等 → X
    t = t.replace(/\\(?:boldsymbol|mathbf|mathrm|mathit|mathbb|text|operatorname)\s*\{([^{}]*)\}/g, '$1')
  }
  // 常见符号
  const SYM: Record<string, string> = {
    '\\times': '×', '\\div': '÷', '\\cdot': '·', '\\pm': '±', '\\mp': '∓',
    '\\leq': '≤', '\\geq': '≥', '\\neq': '≠', '\\le': '≤', '\\ge': '≥', '\\ne': '≠',
    '\\approx': '≈', '\\infty': '∞', '\\angle': '∠', '\\triangle': '△',
    '\\pi': 'π', '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ', '\\theta': 'θ',
    '\\lambda': 'λ', '\\mu': 'μ', '\\circ': '°', '\\degree': '°', '\\perp': '⊥',
    '\\parallel': '∥', '\\Rightarrow': '⇒', '\\rightarrow': '→',
  }
  for (const [k, v] of Object.entries(SYM)) t = t.split(k).join(v)
  // 上标 ^{2} / ^2 → ²（单字符常见情况）
  const SUP: Record<string, string> = {
    '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵',
    '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', 'n': 'ⁿ', '+': '⁺', '-': '⁻',
  }
  t = t.replace(/\^\{([^{}]*)\}/g, (_, d: string) => (d.length === 1 && SUP[d] ? SUP[d] : `^(${d})`))
  t = t.replace(/\^([0-9n])/g, (_, d: string) => SUP[d] || `^${d}`)
  // 下标 _{...} → _(...)
  t = t.replace(/_\{([^{}]*)\}/g, '_($1)')
  // \left \right \, \! 等间距 / 控制命令直接删掉
  t = t.replace(/\\(?:left|right|big|Big|,|!|;|:|quad|qquad)/g, '')
  // 残留的 \xxx 命令：去掉反斜杠保留名字
  t = t.replace(/\\([a-zA-Z]+)/g, '$1')
  // 残留花括号
  t = t.replace(/[{}]/g, '')
  return t
}

const TRANSCRIBE_PROMPT = `请把这张图片里的全部文字内容逐字转写成纯文本。

要求：
- 完整保留题号、题目、选项（A/B/C/D）、表格
- 数学公式用「人类直接可读的纯文本」表示，绝对不要用 LaTeX：
  · 分数写成 a/b 或 (a+b)/c；上标用 ² ³ ⁿ 或 ^；根号用 √；直接用 π × ÷ ≤ ≥ ≠ ± ∞ ∠ ° 等 Unicode 符号
  · 不要出现 \\boldsymbol、\\dfrac、\\frac、\\sqrt、$ 这类标记
- 按从上到下、从左到右的阅读顺序转写
- 只输出图片里的内容本身，不要解答、不要翻译、不要添加说明`

/** 把一张图片转写成文本（公式为人类可读纯文本）。 */
export async function extractTextFromImage(imageBase64: string, mimeType: string): Promise<string> {
  const raw = await callVisionText(TRANSCRIBE_PROMPT, imageBase64, mimeType)
  return latexToReadable(raw)
}

/** 判断上传文件是否为图片（按扩展名 + MIME 双重判断）。 */
export function isImageUpload(fileName: string, mimeType: string): boolean {
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(fileName) || (mimeType || '').startsWith('image/')
}

// ── 配图：转写 + 把原卷该页图安回题干 ────────────────────────
//
// 说明：vision 模型给的 bounding box 坐标不可靠（实测会把图框到完全无关的另一道题），
// 因此不做"精确裁剪"。改为：把上传的原卷整页保存下来，凡是配了图的题，
// 题干处内联这一整页原图（点击可看大图）——图一定是对的，老师一眼能找到。

const TRANSCRIBE_FIG_PROMPT = `请把这张图片（通常是一页试卷 / 习题）逐字转写成纯文本。

要求：
- 完整保留题号、题目、A/B/C/D 选项，按从上到下、从左到右的阅读顺序
- 数学公式用「人类可读纯文本」：分数 a/b；上标 ² ³ ⁿ 或 ^；根号 √；直接用 π × ÷ ≤ ≥ ≠ ± ∠ ° 等 Unicode 符号；绝对不要用 \\boldsymbol \\dfrac \\frac \\sqrt $ 这类 LaTeX 标记
- 如果某道题配有图形（几何图、图案、函数图像、统计图、数轴、表格图等），就在该题文字里需要插图的位置插入一个标记 [图]
- 只输出转写内容，不要解答、不要翻译、不要添加说明`

/**
 * 转写图片，并为含配图的题安上「原卷该页图」。
 * - 把上传的原图（缩放后）存到 figureDir，得到一个公开 URL
 * - vision 转写，模型在配了图的题里插 [图] 标记
 * - 把 [图] 替换成 ![图](原卷该页 URL)——前端会渲染成可点击放大的图片
 *
 * 不做精确裁剪：vision 给的坐标不可靠，宁可给整页（一定对），也不给错位的裁剪。
 *
 * @param figureDir  原图落盘目录（绝对路径）
 * @param urlBase    对应的公开 URL 前缀（如 /uploads/lesson_figures/123）
 * @param filePrefix 文件名前缀，避免多页之间冲突（如 p0 / p1）
 */
export async function transcribeImageWithFigures(
  imageBuffer: Buffer,
  mimeType: string,
  figureDir: string,
  urlBase: string,
  filePrefix: string,
): Promise<string> {
  // 1. 保存原卷该页（按 EXIF 自动转正 + 缩放，控制体积，仍足够清晰）
  let pageUrl = ''
  try {
    fs.mkdirSync(figureDir, { recursive: true })
    const fileName = `${filePrefix}_page.jpg`
    await sharp(imageBuffer)
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .jpeg({ quality: 84 })
      .toFile(path.join(figureDir, fileName))
    pageUrl = `${urlBase}/${fileName}`
  } catch (e) {
    logger.warn('[vision] 原卷图保存失败', e)
  }

  // 2. 转写（模型为配图题插 [图] 标记）
  let raw: string
  try {
    raw = await callVisionText(TRANSCRIBE_FIG_PROMPT, imageBuffer.toString('base64'), mimeType, 10000)
  } catch (e) {
    logger.warn('[vision] 图片识别失败', e)
    throw e instanceof Error ? e : new Error('图片识别失败')
  }
  let text = latexToReadable(raw)

  // 3. [图] → 原卷该页图（裁剪不可靠，直接给整页）
  if (pageUrl) {
    text = text.replace(/\[图\s*\d*\]/g, `\n\n![图](${pageUrl})\n\n`)
  } else {
    text = text.replace(/\[图\s*\d*\]/g, '')
  }
  return text
}
