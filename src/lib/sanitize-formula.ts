/**
 * 公式占位符 sanitize 工具（防 [公式] / [公式N] 等坏占位泄露到前端）。
 *
 * 历史包袱：
 *   - docx-media.ts 抽取阶段会给 WMF/EMF/oMath 公式占位 `[公式N]`（带编号），N 对应 eq_N.png
 *   - inlineImagePlaceholders 把成功转换的 `[公式N]` 替换为 `![公式](url/eq_N.png)`
 *   - 失败的 `[公式N]` 留着，提示前端"这里原本有公式但转换失败"
 *   - AI 解析时违反 prompt 偷偷生成无编号 `[公式]`（看到残缺题干就填占位）
 *
 * 现在的兜底策略：
 *   - 任何写入 DB 的 question_text / standard_answer / explanation 等字段
 *     都跑一遍 sanitize，把残留 `[公式]` / `[公式N]` 替换成 `___`（填空标准占位）
 *   - 注意：调用 sanitize 必须在 inlineImagePlaceholders **之后**，
 *     这样真正能转 PNG 的 `[公式N]` 已经变成 markdown image，
 *     剩下的 `[公式N]` 才是"转换失败"的——也应该退化为 `___` 不让用户看到坏 chip。
 *
 *   - 不动 markdown image `![公式](url/...)`（这种是好的）
 *
 * 配合前端 QuestionText 的兜底渲染：即使后端漏 sanitize，前端遇到任何
 * 形如 `[公式]` / `[公式N]` 的字面文本也会渲染成 `___` 而不是橙色 chip。
 */

/**
 * 把字符串里所有 `[公式]` / `[公式N]` 替换成 `___`（三个下划线，填空标准占位）。
 *
 * 不替换：
 *   - `![公式](url)` markdown 图片引用（合法的公式 PNG）—— 因为 `[公式]` 前有 `!`
 *
 * 实现：用否定后顾 `(?<!!)` 保证不吞掉 markdown image 前缀的 `[`。
 * 多数 JS 环境支持后顾断言（Node 12+ / Safari 16+），项目最低 Node 18 安全。
 */
export function sanitizeFormulaPlaceholders(s: string): string {
  if (typeof s !== 'string' || !s) return s
  // (?<!!) 否定后顾：前一个字符不能是 `!`（避免吞 markdown image ![公式](...))
  return s.replace(/(?<!!)\[公式\d*\]/g, '___')
}

/**
 * 对一个对象的字符串字段批量 sanitize（浅遍历）。
 * 仅处理顶层 string 字段；数组里的 string 元素也处理。
 * 不递归子对象，避免误伤 markdown / JSON 等结构。
 */
export function sanitizeFormulaInObject<T extends Record<string, unknown>>(obj: T): T {
  const out = { ...obj }
  for (const k of Object.keys(out)) {
    const v = (out as Record<string, unknown>)[k]
    if (typeof v === 'string') {
      ;(out as Record<string, unknown>)[k] = sanitizeFormulaPlaceholders(v)
    } else if (Array.isArray(v)) {
      ;(out as Record<string, unknown>)[k] = v.map(item =>
        typeof item === 'string' ? sanitizeFormulaPlaceholders(item) : item,
      )
    }
  }
  return out
}

/**
 * 深度遍历任意 JSON-like 结构，把所有 string 字段都 sanitize。
 * 用于 AI 出题路径（结果通常是 { questions: [{ question_text, options: [...], explanation }, ...] }）：
 * 调用 callAIJson 拿到 parsed 结果后直接传进来，一行覆盖整棵树。
 */
export function deepSanitizeFormula<T>(value: T): T {
  if (value === null || value === undefined) return value
  if (typeof value === 'string') return sanitizeFormulaPlaceholders(value) as unknown as T
  if (Array.isArray(value)) return value.map(deepSanitizeFormula) as unknown as T
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepSanitizeFormula(v)
    }
    return out as unknown as T
  }
  return value
}
