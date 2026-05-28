'use client'

/**
 * exam-imports/[id] 详情页共用基座：数据类型、状态映射常量、纯文本/选项/图片渲染工具。
 * 原 page.tsx 单文件 1153 行，按主题拆分后此文件收敛公共部分。
 */

export interface ImportedQuestion {
  id: number
  exam_import_id: number
  order_index: number
  question_type: string
  question_text: string
  options: string
  standard_answer: string
  explanation: string
  knowledge_point: string
  difficulty: string
  source_text: string
  is_selected: number
  teacher_edited: number
}

export interface GeneratedQuestion {
  id: number
  source_imported_question_id: number
  source_question_text?: string
  exam_import_id: number
  question_type: string
  question_text: string
  options: string
  standard_answer: string
  acceptable_answers: string
  explanation: string
  knowledge_point: string
  difficulty: string
  similarity_note: string
  status: string
}

export interface ExamImportData {
  id: number
  file_name: string
  file_type: string
  subject: string
  grade: string
  class_id: number | null
  class_name: string
  raw_text: string
  images_html: string
  images_dir: string
  status: string
  error_message: string
  note: string
  created_at: string
  imported_questions: ImportedQuestion[]
  generated_questions: GeneratedQuestion[]
}

export interface HomeworkItem {
  id: number
  title: string
  class_id: number
  class_name?: string
  status: string
  subject: string
}

export interface ClassItem {
  id: number
  name: string
  subject: string
  grade: string
}

export const DIFFICULTY_MAP: Record<string, string> = {
  basic: '基础',
  medium: '中等',
  hard: '困难',
}

export const TYPE_MAP: Record<string, string> = {
  choice: '选择题',
  blank: '填空题',
  unknown: '未知',
}

export const STATUS_MAP: Record<string, string> = {
  draft: '草稿',
  saved_to_bank: '已存题库',
  added_to_homework: '已加入作业',
  discarded: '已丢弃',
}

// 从 source_text 或 question_text 中提取 [图片N] 引用，返回图片 URL 列表
// 同时容错 markdown 图片语法 ![alt](url)（虽然 imported_questions 阶段不应该出现，但作为防御）
export function extractQuestionImages(imagesDir: string | undefined, ...texts: string[]): string[] {
  const collectMarkdown = (t: string, into: string[]) => {
    // 用 exec 循环避免 matchAll 的 ES 兼容问题
    const re = /!\[[^\]]*\]\(([^)]+)\)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(t)) !== null) into.push(m[1])
  }
  if (!imagesDir) {
    const urls: string[] = []
    for (const t of texts) {
      if (!t) continue
      collectMarkdown(t, urls)
    }
    return Array.from(new Set(urls))
  }
  const imgDir = imagesDir.replace('public/', '/')
  const images: string[] = []
  for (const t of texts) {
    if (!t) continue
    const refs: string[] = t.match(/\[图片(\d+)\]/g) || []
    for (const ref of refs) {
      const num = ref.match(/\d+/)?.[0]
      if (num) images.push(`${imgDir}/img_${num}.png`)
    }
    collectMarkdown(t, images)
  }
  return Array.from(new Set(images))
}

// 渲染文本：[公式N] / [公式] → `___` 填空占位（不再橙色 chip）；[图片N] 显示为浅色 chip
//（图片由下方 extractQuestionImages 单独渲染缩略图），避免重复渲染。
export function renderTextWithFormula(text: string) {
  if (!text) return <>{text}</>
  const parts = text.split(/(\[公式\d*\]|\[图片\d+\])/)
  return (
    <>
      {parts.map((part, i) => {
        if (/^\[公式\d*\]$/.test(part)) {
          // 公式占位兜底——见 src/lib/sanitize-formula.ts
          return <span key={i}>___</span>
        }
        if (/^\[图片\d+\]$/.test(part)) {
          return (
            <span key={i} className="inline-block mx-0.5 px-1.5 py-0.5 bg-n-100 text-n-500 text-xs rounded">
              {part}
            </span>
          )
        }
        return <span key={i}>{part}</span>
      })}
    </>
  )
}

export function parseOptions(optionsStr: string): Record<string, string> {
  try {
    const parsed = JSON.parse(optionsStr)
    if (Array.isArray(parsed)) {
      const result: Record<string, string> = {}
      parsed.forEach((opt: string) => {
        const match = opt.match(/^([A-Z])[.、．:：]\s*(.*)$/)
        if (match) result[match[1]] = match[2]
        else result[String.fromCharCode(65 + Object.keys(result).length)] = opt
      })
      return result
    }
    return parsed
  } catch {
    return {}
  }
}

export function renderOptions(optionsStr: string) {
  const opts = parseOptions(optionsStr)
  const entries = Object.entries(opts)
  if (entries.length === 0) return null
  return (
    <div className="ml-4 mt-1 space-y-0.5">
      {entries.map(([key, val]) => (
        <div key={key} className="text-sm text-n-600">
          <span className="font-medium">{key}.</span> {val}
        </div>
      ))}
    </div>
  )
}
