// 极简 markdown 渲染器：只处理 **加粗**、行首 - / 数字. 列表项、双换行段落分隔
// 用于教师端预览周报正文 —— 避免引入 react-markdown 等重型依赖
// 其他 markdown 语法（标题、链接、代码块等）一律按纯文本兜底
import React from 'react'

function renderInline(text: string, baseKey: string): React.ReactNode[] {
  // 处理 **xxx** 加粗，简单两遍切分
  const out: React.ReactNode[] = []
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  parts.forEach((p, i) => {
    if (!p) return
    if (p.startsWith('**') && p.endsWith('**') && p.length >= 4) {
      out.push(<strong key={`${baseKey}-b-${i}`}>{p.slice(2, -2)}</strong>)
    } else {
      out.push(<React.Fragment key={`${baseKey}-t-${i}`}>{p}</React.Fragment>)
    }
  })
  return out
}

export function renderMarkdown(text: string): React.ReactNode {
  if (!text) return null
  // 按双换行切段落
  const paragraphs = text.split(/\n\s*\n/)
  return paragraphs.map((para, pi) => {
    const trimmed = para.trim()
    if (!trimmed) return null
    const lines = trimmed.split('\n')
    // 段落内逐行渲染：列表项前缀单独处理
    return (
      <p key={`p-${pi}`} className="leading-relaxed mb-3 last:mb-0">
        {lines.map((line, li) => {
          const listMatch = line.match(/^\s*(?:-|\d+[.、）)])\s*(.+)$/)
          if (listMatch) {
            return (
              <span key={`l-${pi}-${li}`} className="block pl-4 -indent-3 my-0.5">
                <span className="text-n-500 mr-1">•</span>
                {renderInline(listMatch[1], `l-${pi}-${li}`)}
              </span>
            )
          }
          return (
            <span key={`l-${pi}-${li}`} className="block">
              {renderInline(line, `l-${pi}-${li}`)}
            </span>
          )
        })}
      </p>
    )
  })
}

interface MarkdownProps {
  text: string
  className?: string
}

export default function Markdown({ text, className = '' }: MarkdownProps) {
  return <div className={className}>{renderMarkdown(text)}</div>
}
