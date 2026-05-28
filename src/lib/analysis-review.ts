/**
 * AI 解析自我审校（LLM-as-judge）
 *
 * 背景：lesson-prep AI 生成 deep_analysis / 同类题解析时，可能在题面残缺 / 含乱字符
 * 的情况下"自由发挥"——引入题面没出现的变量、编造几何关系（例：题面没有 M 在 BC 上，
 * AI 却写出 "BM=BC-CM=3-x"）。
 *
 * 解决：生成完成后**再调一次 AI** 做一致性审校。
 * 输出 verdict ∈ {ok, minor, major}：
 *   - ok：完全对得上，写库
 *   - minor：有小瑕疵但主要结论正确，写库
 *   - major：编造变量 / 几何关系，**作废重写一次**；二次仍 major → 拒绝写库 + 返回错误
 *
 * 代价：每段解析多调 1 次 AI（review 用 maxTokens=500，比 generate 便宜）。重试时再多 2 次。
 * 收益：教师不再看到"驴头不对马嘴"的解析。
 */

import { callAIJson } from './ai'
import { logger } from './logger'

export type ReviewVerdict = 'ok' | 'minor' | 'major'

export interface AnalysisReviewResult {
  verdict: ReviewVerdict
  consistent: boolean
  issues: string[]
}

function buildReviewPrompt(args: {
  questionText: string
  analysisText: string
  knowledgePoint?: string
  standardAnswer?: string
}): string {
  return `你是一位严谨的数学审校老师，请检查下面这份"AI 写的解析"是否跟"原题"对得上。**只做一致性审校，不替代解题**。

# 原题

${args.questionText}

# 原题元数据
- 考点：${args.knowledgePoint || '（未标注）'}
- 标准答案：${args.standardAnswer || '（未标注）'}

# AI 写的解析

${args.analysisText}

# 审校规则（严格）

⚠️ 这是最关键的检查：

1. **变量一致性**：解析里出现的所有字母变量 / 几何符号（如 A、B、M、B'、CM、∠BPC、△ABC 等）必须**原题里明确出现过**。如果解析引入了原题没有的变量，标记 major。
2. **几何关系一致性**：解析里描述的几何关系（如"M 在 BC 上"、"BM=BC-CM"）必须能从原题直接推出来。如果解析凭空假设了原题没说的几何关系，标记 major。
3. **数字 / 等式一致性**：解析里的条件数字（如 "AB=3"）必须跟原题给的一致。
4. **逻辑自洽**：解析步骤是否前后矛盾（如"由翻折得 X" 然后又说"X 不成立"）。
5. **结论一致**：解析得出的答案是否跟标准答案一致（如果原题给了标准答案）。

# 注意

- 题面里如果有 \`![公式](url)\` markdown image 或 \`[公式N]\` 占位符——**说明那个位置的具体内容你看不到**。解析里如果用了"AB"、"CP" 之类，**只要原题文字里出现过相同字符**（不是图片里），就算一致；如果解析用了原题文字里**完全没出现**的变量（如 M 没在原题文字出现却被用），就是 major。
- 解析里"显然"、"易得"这种没充分推理的步骤，最多算 minor。
- 解析篇幅不长但逻辑通顺、变量都来自原题——算 ok。

# 输出格式（严格 JSON）

{
  "verdict": "ok" | "minor" | "major",
  "consistent": true | false,
  "issues": ["..."]
}

- verdict=ok：consistent=true，issues 可空
- verdict=minor：consistent=true，issues 列具体小问题
- verdict=major：consistent=false，issues 列具体编造的变量 / 错误几何关系（每条 ≤30 字）

直接输出 JSON，不要前后说明。`
}

/**
 * 审校一段解析跟原题是否对得上。
 * 失败时退化为 verdict='minor'（不阻塞主流程，宁可漏判也不要把审校自身的失败传给用户）。
 */
export async function reviewAnalysisConsistency(args: {
  questionText: string
  analysisText: string
  knowledgePoint?: string
  standardAnswer?: string
}): Promise<AnalysisReviewResult> {
  try {
    const parsed = await callAIJson<{ verdict?: string; consistent?: boolean; issues?: unknown }>({
      prompt: buildReviewPrompt(args),
      system: '你是一位严谨的数学审校老师，只输出 JSON。',
      maxTokens: 800,
      temperature: 0.1,
    })
    const verdict: ReviewVerdict =
      parsed.verdict === 'ok' || parsed.verdict === 'minor' || parsed.verdict === 'major'
        ? parsed.verdict
        : 'minor'
    return {
      verdict,
      consistent: verdict !== 'major' && !!parsed.consistent,
      issues: Array.isArray(parsed.issues)
        ? (parsed.issues as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 8)
        : [],
    }
  } catch (e) {
    logger.warn(`[analysis-review] AI 审校失败（不阻塞主流程，降级为 minor）: ${e instanceof Error ? e.message : String(e)}`)
    return { verdict: 'minor', consistent: true, issues: [] }
  }
}
