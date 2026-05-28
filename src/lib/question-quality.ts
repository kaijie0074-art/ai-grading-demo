/**
 * 题面质量检测 —— 判断 question_text 是否因公式 / 占位符过多而无法支持 AI 深度解析 / 出题。
 *
 * 背景：lesson-prep 导入的 docx 里大量数学符号是 MathType 公式（WMF/EMF），
 * 转 PNG 后题面里以 markdown image `![公式](url)` 占位。AI 看不到图片内容，
 * 只看到一堆 `![公式]` 字符串——在这种残缺信息上跑深度解析 / 出同类题必然瞎写：
 *   - 引入题面里没出现的变量（如把 P 误当 M）
 *   - 编造几何关系（如说 "BM=BC-CM" 但 M 根本不在 BC 上）
 *   - 给出错误的解题步骤
 *
 * 对策：所有 AI 解析入口（deep-analysis / generate-similar / 教师版导出升级解析）
 *   调 AI 前先跑 analyzeQuestionFragmentation，碎片化的题直接拒绝/跳过 +
 *   返回友好错误提示教师"先编辑题面把公式补成纯文字"。
 */

export interface FragmentationInfo {
  /** markdown image + [公式N] + ___ 三种占位符总数 */
  placeholders: number
  /** 去掉占位符 + 标点后剩余的中文字符数（粗略表示"可读题面"的体量） */
  readableChineseChars: number
  /** readableChineseChars / placeholders —— 每个公式旁边大约有多少字描述 */
  ratio: number
  /**
   * 严重碎片化（AI 解析必然瞎写）的判定：
   *   - 占位符 ≥ 5（足够多，确实是公式题不是偶尔出现）
   *   - 且 ratio < 5（每个占位符旁边连 5 个汉字都没有，描述不够 AI 推理）
   */
  isFragmented: boolean
}

const MARKDOWN_IMAGE_RE = /!\[[^\]]*\]\([^)]+\)/g
const FORMULA_TOKEN_RE = /\[公式\d*\]/g
const BLANK_RE = /___+/g
const CHINESE_CHAR_RE = /[一-龥]/g

export function analyzeQuestionFragmentation(text: string): FragmentationInfo {
  if (typeof text !== 'string' || !text) {
    return { placeholders: 0, readableChineseChars: 0, ratio: Infinity, isFragmented: false }
  }
  const placeholders =
    (text.match(MARKDOWN_IMAGE_RE) || []).length +
    (text.match(FORMULA_TOKEN_RE) || []).length +
    (text.match(BLANK_RE) || []).length

  const cleaned = text
    .replace(MARKDOWN_IMAGE_RE, '')
    .replace(FORMULA_TOKEN_RE, '')
    .replace(BLANK_RE, '')

  const readableChineseChars = (cleaned.match(CHINESE_CHAR_RE) || []).length
  const ratio = placeholders > 0 ? readableChineseChars / placeholders : Infinity
  const isFragmented = placeholders >= 5 && ratio < 5

  return { placeholders, readableChineseChars, ratio, isFragmented }
}

/**
 * 给用户的友好错误消息。
 * 用于 deep-analysis / generate-similar 等 AI 入口拒绝碎题时返回。
 */
export function fragmentationErrorMessage(info: FragmentationInfo): string {
  return (
    `这道题包含 ${info.placeholders} 个公式 / 占位符，纯文字描述只有 ${info.readableChineseChars} 字——` +
    `AI 无法看到公式图里的内容，在这种残缺信息上生成的解析 / 同类题必然不准。\n\n` +
    `建议：在题目卡片上点"编辑"按钮，把题面里的关键公式补成纯文字描述（如 "AB=3、BC=4、矩形 ABCD"），` +
    `保存后再生成 AI 解析或同类题。`
  )
}
