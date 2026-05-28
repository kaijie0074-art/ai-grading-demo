import { describe, it, expect, vi, afterEach } from 'vitest'
import { parseAIJson, parseMarkdownReport } from './ai-json'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('parseAIJson', () => {
  it('解析原样合法 JSON', () => {
    expect(parseAIJson('{"a":1,"b":"x"}')).toEqual({ a: 1, b: 'x' })
  })

  it('剥离 ```json 代码围栏', () => {
    expect(parseAIJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
  })

  it('剥离无语言标记的 ``` 围栏', () => {
    expect(parseAIJson('```\n{"a":1}\n```')).toEqual({ a: 1 })
  })

  it('从夹带散文的文本中截取首尾大括号', () => {
    expect(parseAIJson('结果如下：{"a":1} 完毕')).toEqual({ a: 1 })
  })

  it('修复尾随逗号', () => {
    expect(parseAIJson('{"a":1,}')).toEqual({ a: 1 })
  })

  it('修复对象间缺失的逗号', () => {
    expect(parseAIJson('{"list":[{"a":1}{"a":2}]}')).toEqual({ list: [{ a: 1 }, { a: 2 }] })
  })

  it('把字符串里的裸控制字符替换成空格', () => {
    expect(parseAIJson('{"a":"line1\nline2"}')).toEqual({ a: 'line1 line2' })
  })

  it('彻底无法解析时抛错', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(() => parseAIJson('这根本不是 JSON')).toThrow()
  })
})

describe('parseMarkdownReport', () => {
  it('按 ## 小标题切分五个字段', () => {
    const r = parseMarkdownReport(
      '## 本周完成情况\n完成了3次作业\n\n## 亮点\n计算准确\n\n## 主要问题\n审题不仔细\n\n## 训练建议\n多做练习\n\n## 家长配合\n督促复习'
    )
    expect(r.summary).toBe('完成了3次作业')
    expect(r.progress).toBe('计算准确')
    expect(r.problems).toBe('审题不仔细')
    expect(r.actions).toBe('多做练习')
    expect(r.parentSuggestion).toBe('督促复习')
  })

  it('识别 **加粗** 独立成行的标题', () => {
    const r = parseMarkdownReport('**本周总评**\n表现稳定\n\n**本周亮点**\n进步明显')
    expect(r.summary).toBe('表现稳定')
    expect(r.progress).toBe('进步明显')
  })

  it('识别「一、二、」中文序号标题', () => {
    const r = parseMarkdownReport('一、完成情况\n做了作业\n\n二、存在问题\n审题失误')
    expect(r.summary).toBe('做了作业')
    expect(r.problems).toBe('审题失误')
  })

  it('无任何可识别标题时整段兜底进 summary', () => {
    const r = parseMarkdownReport('就是一段没有任何标题的普通文字')
    expect(r.summary).toBe('就是一段没有任何标题的普通文字')
  })

  it('fullText 始终保留 trim 后的原文', () => {
    const r = parseMarkdownReport('  ## 亮点\n很好  ')
    expect(r.fullText).toBe('## 亮点\n很好')
  })
})
