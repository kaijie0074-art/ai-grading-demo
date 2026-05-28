/**
 * 答案归一化与判分工具
 *
 * 历史背景：填空题 / 答题卡填空 / 单选 / 判断 三处判分逻辑曾各自实现，
 * 容易出现「学生答 a 标答 A 被判错」「全角空格 / 半角空格不一致」之类的误判。
 * 本文件抽出共用归一化函数，三处统一调用。
 */

/** 常见全角字母 / 数字 / 符号 → 半角映射 */
const FULLWIDTH_REGEX = /[！-～]/g

/** 将全角 ASCII 字符（U+FF01..U+FF5E）映射回半角 ASCII（U+0021..U+007E） */
function toHalfWidth(s: string): string {
  return s.replace(FULLWIDTH_REGEX, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
}

/**
 * 填空题归一化：用于填空题答案比对（包括 objective_homeworks 提交、答题卡填空）
 * - 全角 → 半角
 * - 去除所有空白（含半角空格 \s 与全角空格 　）
 * - 统一小写
 * - 不动中英文标点（数学题里 ; ； 含义不同，保守起见保留）
 */
export function normalizeBlankAnswer(s: string | null | undefined): string {
  if (s == null) return ''
  return toHalfWidth(String(s))
    .replace(/[\s　]/g, '')
    .toLowerCase()
}

/**
 * 单选 / 判断题归一化：用于答题卡 single_choice / judge 与 objective_homeworks choice。
 * AI 视觉识别可能返回小写 'a'，标答常为大写 'A'，必须 toUpperCase 后比对。
 * - 去首尾空白
 * - toUpperCase
 */
export function normalizeChoiceAnswer(s: string | null | undefined): string {
  if (s == null) return ''
  return String(s).trim().toUpperCase()
}

/**
 * 判断填空题学生答案是否命中标准答案或任意可接受答案。
 * 调用方传入 acceptableList（已 split），不在这里管解析。
 */
export function isBlankAnswerCorrect(
  studentAnswer: string,
  standardAnswer: string,
  acceptableList: string[] = [],
): boolean {
  const ns = normalizeBlankAnswer(studentAnswer)
  if (!ns) return false
  if (ns === normalizeBlankAnswer(standardAnswer)) return true
  return acceptableList.some(a => normalizeBlankAnswer(a) === ns)
}
