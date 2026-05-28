import { logger } from './logger'

/**
 * AI 返回内容的纯解析工具。
 *
 * 从 ai.ts 抽出：这两个函数不依赖 db / SDK，是纯字符串处理逻辑，
 * 独立成模块后既能被单元测试干净覆盖，也避免测试时被动加载数据库。
 * ai.ts 仍 re-export 它们，既有 `import { parseAIJson } from '@/lib/ai'` 不受影响。
 */

/** 清理 AI 返回的 JSON 字符串：去 markdown 标记和控制字符，然后解析。
 *  增强：失败时尝试常见修复（尾随逗号 / 错位逗号 / 未闭合字符串）+ 打印原始返回 */
export function parseAIJson<T = Record<string, unknown>>(raw: string): T {
  const original = raw
  let text = raw.trim()
  if (text.startsWith('```json')) text = text.slice(7)
  else if (text.startsWith('```')) text = text.slice(3)
  if (text.endsWith('```')) text = text.slice(0, -3)
  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    text = text.slice(firstBrace, lastBrace + 1)
  }
  text = text.replace(/[\x00-\x1f]+/g, ' ').trim()

  // 尝试 1：原样
  try { return JSON.parse(text) as T } catch (e1) {
    // 尝试 2：常见修复
    let repaired = text
      .replace(/,\s*([}\]])/g, '$1')         // 尾随逗号 `,}` `,]`
      .replace(/}(\s*){/g, '},$1{')          // 缺逗号的对象拼接 `}{` → `},{`
      .replace(/](\s*)\[/g, '],$1[')         // 缺逗号的数组拼接
      .replace(/(["\d\]}])(\s*)"([a-zA-Z_]\w*)\s*:/g, '$1,$2"$3":')  // 字段间缺逗号
    try { return JSON.parse(repaired) as T } catch (e2) {
      // 尝试 3：把所有 `\` 后跟非合法转义字符的位置修掉（题目里夹杂的反斜杠）
      repaired = repaired.replace(/\\(?!["\\/bfnrtu])/g, '\\\\')
      try { return JSON.parse(repaired) as T } catch (e3) {
        // 全部失败：dev 模式打印原始返回的前后各 500 字符，便于排查
        if (process.env.NODE_ENV !== 'production') {
          logger.error('[parseAIJson] 解析失败。原始返回前 500 字:\n', original.slice(0, 500))
          logger.error('[parseAIJson] 原始返回后 500 字（含失败位置上下文）:\n', original.slice(-500))
        }
        throw e3
      }
    }
  }
}

/**
 * 把 AI 返回的"长 markdown 周报"按小标题切成 summary/progress/problems/actions/parentSuggestion 五段。
 *
 * 用于 P6-D 兜底：当 AI 不听话返回纯 markdown 时，仍然能把内容映射到结构化字段，
 * 而不是把整段塞到 problems+actions（家长端看到缺顶缺底页面）。
 *
 * 启发式：识别中文一二三四五开头、井号 # / ## / ###、加粗 ** 包裹的小标题。
 * 关键词 → 字段映射：
 *   总评/概述/完成情况   → summary
 *   亮点/进步/表现       → progress
 *   问题/待提升/不足     → problems
 *   建议/训练/练习/行动  → actions
 *   家长/配合            → parentSuggestion
 */
export function parseMarkdownReport(raw: string): {
  summary: string
  progress: string
  problems: string
  actions: string
  parentSuggestion: string
  fullText: string
} {
  const fullText = raw.trim()
  const result = { summary: '', progress: '', problems: '', actions: '', parentSuggestion: '', fullText }

  // 按行扫描，识别小标题；非标题行附加到上一个标题对应的字段
  const lines = fullText.split(/\r?\n/)
  // 标题正则：## xxx / **xxx** / 一、xxx / 二、 xxx 等
  const isHeading = (line: string): string | null => {
    const stripped = line.trim()
    if (!stripped) return null
    // ## 标题
    const mdMatch = stripped.match(/^#{1,4}\s*(.+?)\s*$/)
    if (mdMatch) return mdMatch[1].replace(/\*+/g, '').trim()
    // **加粗** 独立成行
    const boldMatch = stripped.match(/^\*\*\s*(.+?)\s*\*\*[：:。]?$/)
    if (boldMatch) return boldMatch[1].trim()
    // 一、xxx / 1. xxx / （一）xxx
    const cnMatch = stripped.match(/^[（(]?[一二三四五六七八九十0-9]+[)）、.．]\s*(.+?)[：:]?$/)
    if (cnMatch && stripped.length < 30) return cnMatch[1].replace(/\*+/g, '').trim()
    return null
  }

  const classify = (heading: string): keyof typeof result | null => {
    const h = heading.toLowerCase()
    if (/总评|概述|完成情况|整体情况|本次作业|本周表现/.test(h)) return 'summary'
    if (/亮点|进步|表现|优点|做得好/.test(h)) return 'progress'
    if (/问题|待提升|不足|薄弱|暴露/.test(h)) return 'problems'
    if (/建议|训练|练习|行动|安排|后续|措施/.test(h) && !/家长/.test(h)) return 'actions'
    if (/家长|配合|寄语/.test(h)) return 'parentSuggestion'
    return null
  }

  let currentField: keyof typeof result | null = null
  const buf: Record<string, string[]> = { summary: [], progress: [], problems: [], actions: [], parentSuggestion: [] }

  for (const line of lines) {
    const heading = isHeading(line)
    if (heading) {
      const target = classify(heading)
      currentField = target
      continue
    }
    if (currentField && line.trim()) {
      // 去掉每行行首的 markdown 标记
      const cleaned = line.replace(/^\s*[-*•]\s*/, '').replace(/^\*\*(.+?)\*\*[：:]?\s*/, '$1：').trim()
      if (cleaned) buf[currentField].push(cleaned)
    }
  }

  result.summary = buf.summary.join('\n').trim()
  result.progress = buf.progress.join('\n').trim()
  result.problems = buf.problems.join('\n').trim()
  result.actions = buf.actions.join('\n').trim()
  result.parentSuggestion = buf.parentSuggestion.join('\n').trim()

  // 如果一段也没切出来，把全文作为 summary 兜底，避免家长端完全空白
  if (!result.summary && !result.progress && !result.problems && !result.actions && !result.parentSuggestion) {
    result.summary = fullText
  }

  return result
}
