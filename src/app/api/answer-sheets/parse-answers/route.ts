import { NextResponse } from 'next/server'
import { buildAnswerExtractPrompt } from '@/lib/prompts'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope } from '@/lib/owner'
import { extractDocxWithMedia, extractTextFromPDF } from '@/lib/docx-media'
import { extractTextFromImage, isImageUpload } from '@/lib/vision'
import type { AnswerSheetQuestionGroup } from '@/lib/answer-sheet'
import { logger } from '@/lib/logger'
import { takeUploadFile } from '@/lib/upload'

/**
 * 从答案 / 解析文档提取每题标准答案
 *
 * 输入：multipart/form-data
 *   - file: PDF / DOCX
 *   - groups (可选): JSON 字符串，答题卡现有题目结构。提供后可让 AI 知道每题是单选 / 多选 / 判断 / 填空，提取更准
 *
 * 输出：{ answers: { "题号": "答案" }, matched: number, total: number }
 */

interface ExtractResult {
  answers?: Record<string, string>
}

const TYPE_LABEL: Record<string, string> = {
  single_choice: '单选',
  multi_choice: '多选',
  judge: '判断对错',
  fill_blank: '填空',
}

function buildHint(groups?: AnswerSheetQuestionGroup[]): string {
  if (!groups || groups.length === 0) return ''
  return groups.map(g => `${g.start_no}-${g.end_no}：${TYPE_LABEL[g.type] || g.type}`).join('；')
}

/** 把 AI 输出的答案做归一化（对/错符号、空白清理） */
function normalizeAnswer(value: unknown): string {
  if (typeof value !== 'string') return ''
  let s = value.trim()
  // √ / × / T / F 转 对/错
  if (/^[√✓Tt对]+$/.test(s)) return '对'
  if (/^[×✗xXFf错]+$/.test(s)) return '错'
  // 去掉 markdown 强调
  s = s.replace(/^\*+|\*+$/g, '').trim()
  return s
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(request: Request) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  try {
    const formData = await request.formData()
    const up = takeUploadFile(formData)
    if (!up.ok) return up.res
    const file = up.file

    const fileName = file.name.toLowerCase()
    const isPDF = fileName.endsWith('.pdf')
    const isDocx = fileName.endsWith('.docx')
    const isImage = isImageUpload(fileName, file.type || '')
    if (!isPDF && !isDocx && !isImage) {
      return NextResponse.json({ error: '仅支持 PDF / Word / 图片' }, { status: 400 })
    }

    // 可选的题目结构提示
    let groups: AnswerSheetQuestionGroup[] | undefined
    try {
      const raw = formData.get('groups')
      if (typeof raw === 'string' && raw.trim()) {
        groups = JSON.parse(raw) as AnswerSheetQuestionGroup[]
      }
    } catch { /* ignore */ }

    const bytes = await file.arrayBuffer()
    let rawText: string
    if (isPDF) {
      rawText = await extractTextFromPDF(new Uint8Array(bytes))
    } else if (isImage) {
      rawText = await extractTextFromImage(Buffer.from(bytes).toString('base64'), file.type || 'image/png')
    } else {
      const result = await extractDocxWithMedia(Buffer.from(bytes), '_answer_parse')
      rawText = result.rawText
    }
    if (!rawText.trim()) {
      return NextResponse.json({ error: '文档内容为空' }, { status: 400 })
    }
    if (rawText.length > 50000) rawText = rawText.slice(0, 50000)

    const hint = buildHint(groups)
    const prompt = buildAnswerExtractPrompt(rawText, hint)
    const result = await callAIJson<ExtractResult>({
      prompt,
      system: '你是一位严谨的试卷答案提取助手，只输出 JSON。',
      maxTokens: 8000,
      temperature: 0,
    })

    const raw = result.answers && typeof result.answers === 'object' ? result.answers : {}
    const cleaned: Record<string, string> = {}
    for (const [k, v] of Object.entries(raw)) {
      const noNum = parseInt(k)
      if (!Number.isInteger(noNum) || noNum < 1) continue
      const norm = normalizeAnswer(v)
      if (!norm) continue
      cleaned[String(noNum)] = norm
    }

    // 统计命中率（如果传了 groups）
    let total = 0
    let matched = 0
    if (groups) {
      for (const g of groups) {
        for (let n = g.start_no; n <= g.end_no; n++) {
          total++
          if (cleaned[String(n)]) matched++
        }
      }
    } else {
      total = Object.keys(cleaned).length
      matched = total
    }

    return NextResponse.json({ answers: cleaned, matched, total })
  } catch (err) {
    logger.error('[answer-sheets/parse-answers]', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
