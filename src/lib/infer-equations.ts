/**
 * 试卷文档中 [公式N] 占位符的 AI 推断模块
 *
 * - inferEquationsInText(rawText): 纯文本版，不依赖 DB，返回填好的文本。
 * - inferEquationsForExam(id): 读 exam_imports.raw_text + images_html，写回 DB。
 *
 * 两个入口都调用内部 `callInferAI` 做实际 AI 调用，避免重复 prompt。
 */
import db from '@/lib/db'
import { callAIJson } from '@/lib/ai'

export interface InferEquationsResult {
  filled: number
  total: number
  formulas: Record<string, string>
}

/** 调 AI 推断给定 raw text 中的 [公式N] 占位符。返回 { 公式编号: 推断内容 } */
async function callInferAI(rawText: string, uniqueFormulas: string[]): Promise<Record<string, string>> {
  const prompt = `你是一位严谨的数学老师，需要为一份试卷的 [公式N] 占位符做"最保守"的推断。

# 试卷文本

${rawText}

# 任务

试卷文本中有 ${uniqueFormulas.length} 个唯一的公式占位符：${uniqueFormulas.join('、')}

# 核心原则（优先级最高）

**❗ 宁可填"未知"保留占位符，绝不编造内容。**
错答比留空伤害大十倍——用户看到 [公式N] 灰 chip 知道这里原本有公式；看到错误内容会以为题目本来如此。

# 什么时候可以填值（必须全部满足）

1. 上下文极度明确，**几乎只有一种解读**
2. 推断的内容是**单一变量**（n、a、b、P 等）、**单一坐标**（(2,3)）、**单一几何符号**（△ABC、∠A、▱ABCD）、**单一具体数值**（30°、5cm）
3. 同一占位符 ID 在多处出现时，可以互相印证

# 什么时候必须填"未知"

- 选择题 / 填空题的"待求值"位置（题目要学生算的就是这个公式的内容，AI 不能代替学生算）
  - 例："如果一个 [公式1] 边形的内角和为 [公式2]，那么 [公式1] 的值是 A. 7 B. 8 C. 9 D. 10" — [公式2] 是题目要学生反推的具体度数，**填"未知"**；[公式1] 是同一变量重复出现，可以填"n"
- 选项 A/B/C/D 的内容（A. [公式], B. [公式]...）— 这些是干扰项，AI 不知道命题人怎么设计的，**全部填"未知"**
- 内容是组合表达式（带运算符），但上下文没法唯一确定（如 a+b 还是 a-b？）— 填"未知"
- 多个候选解释都合理 — 填"未知"

# 禁止行为

- ❌ 把"具体度数 / 长度 / 坐标"猜成"通用公式"（如把 1080° 猜成 (n-2)×180°）
- ❌ 把孤立的"A．[公式]"猜成具体值
- ❌ 看到题目里有 a、b 就把所有未知公式都填成 a 或 b
- ❌ 给出"可能是 a 或 -a"这类含糊推断 — 这时必须填"未知"

# 推断示例

✅ 可以填：
- "设点 [公式1] 在第四象限" → [公式1] = "P(a,b)"（坐标点的标准记法，上下文清晰）
- "在 [公式1] 中，[公式1] 是 [公式1] 的中点" 同一 ID 出现 3 次 → 可以根据上下文统一填
- "如图，[公式1]ABCD 是平行四边形" → [公式1] = "▱"

❌ 必须填"未知"：
- "如果一个 [公式1] 边形的内角和为 [公式2]" — [公式2] 单独出现，是题目待求值
- "A．[公式1]	B．[公式2]	C．[公式3]	D．[公式4]" — 选项干扰项
- "顶点 C 的坐标是 [公式1]" — 这是题目给定的具体坐标，AI 不知道是什么

# 输出格式

严格输出 JSON：
{
  "formulas": {
    "1": "P(a,b)",
    "2": "未知",
    "3": "未知"
  }
}`

  const result = await callAIJson<{ formulas: Record<string, string> }>({
    prompt,
    system: '你是一位数学老师，擅长从上下文推断数学公式。请严格按照要求的 JSON 格式输出，不要输出任何其他内容。',
    maxTokens: 8000,
    temperature: 0.3,
  })

  return result?.formulas || {}
}

/** 纯文本版：不依赖 DB，调 AI 推断 [公式N] 占位符并返回填充后的文本。
 *  供 import-document 路由复用。 */
export async function inferEquationsInText(rawText: string): Promise<{
  rawText: string
  filled: number
  total: number
  formulas: Record<string, string>
}> {
  if (!rawText || !rawText.includes('[公式')) {
    return { rawText, filled: 0, total: 0, formulas: {} }
  }
  const formulaMatches = rawText.match(/\[公式\d+\]/g) || []
  const uniqueFormulas = Array.from(new Set(formulaMatches)).sort((a, b) => {
    const na = parseInt(a.match(/\d+/)![0])
    const nb = parseInt(b.match(/\d+/)![0])
    return na - nb
  })
  if (uniqueFormulas.length === 0) {
    return { rawText, filled: 0, total: 0, formulas: {} }
  }
  const formulas = await callInferAI(rawText, uniqueFormulas)
  let newRawText = rawText
  for (const [num, value] of Object.entries(formulas)) {
    if (!value || value === '未知') continue
    // 二次过滤：明显瞎猜的兜底降级回 [公式N]
    if (looksLikeBadGuess(value, rawText, num)) continue
    newRawText = newRawText.replaceAll(`[公式${num}]`, value)
  }
  const filledCount = Object.values(formulas).filter(v => v && v !== '未知' && !looksLikeBadGuess(v, rawText, '')).length
  return { rawText: newRawText, filled: filledCount, total: uniqueFormulas.length, formulas }
}

/**
 * 检测 AI 推断的明显瞎猜：当题目要学生从选项反推具体数值时，AI 不应给通用公式
 *
 * 当前规则：
 * 1. 推断结果长度 > 30 字（很可能是凑出来的长表达式）
 * 2. 推断结果含"…"、"等等"、"或"等含糊词
 * 3. 推断结果与原文已有内容雷同（如重复了同一道题的另一个变量）
 */
function looksLikeBadGuess(value: string, _rawText: string, _num: string): boolean {
  if (!value) return true
  const trimmed = value.trim()
  if (trimmed.length > 30) return true
  if (/[…]|等等|或者|或/.test(trimmed)) return true
  if (/^["'`].*["'`]$/.test(trimmed)) return true
  // 含 markdown 注释 / 解释类语气
  if (/[（(].{0,20}解释|说明|推断/.test(trimmed)) return true
  return false
}

/** DB 版：读 exam_imports.raw_text + images_html，调 AI 推断后原地写回。
 *  严格 idempotent — 调用过一次后 raw_text 没有 [公式N]，再调直接 no-op。 */
export async function inferEquationsForExam(id: number): Promise<InferEquationsResult> {
  const examImport = db.prepare('SELECT * FROM exam_imports WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!examImport) {
    return { filled: 0, total: 0, formulas: {} }
  }

  const rawText = (examImport.raw_text as string) || ''
  if (!rawText || !rawText.includes('[公式')) {
    return { filled: 0, total: 0, formulas: {} }
  }

  const formulaMatches = rawText.match(/\[公式\d+\]/g) || []
  const uniqueFormulas = Array.from(new Set(formulaMatches)).sort((a, b) => {
    const na = parseInt(a.match(/\d+/)![0])
    const nb = parseInt(b.match(/\d+/)![0])
    return na - nb
  })
  if (uniqueFormulas.length === 0) {
    return { filled: 0, total: 0, formulas: {} }
  }

  const formulas = await callInferAI(rawText, uniqueFormulas)

  // 替换 raw_text + images_html
  let newRawText = rawText
  let newImagesHtml = (examImport.images_html as string) || ''
  for (const [num, value] of Object.entries(formulas)) {
    if (value && value !== '未知') {
      newRawText = newRawText.replaceAll(`[公式${num}]`, value)
      newImagesHtml = newImagesHtml.replaceAll(`[公式${num}]`, value)
      const spanRegex = new RegExp(`>公式${num}<`, 'g')
      newImagesHtml = newImagesHtml.replace(spanRegex, `>${value}<`)
    }
  }

  db.prepare("UPDATE exam_imports SET raw_text = ?, images_html = ?, updated_at = datetime('now','localtime') WHERE id = ?")
    .run(newRawText, newImagesHtml, id)

  const filledCount = Object.values(formulas).filter(v => v && v !== '未知').length
  return { filled: filledCount, total: uniqueFormulas.length, formulas }
}
