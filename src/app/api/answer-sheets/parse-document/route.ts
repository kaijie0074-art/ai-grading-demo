import { NextResponse } from 'next/server'
import { buildAnswerSheetStructurePrompt } from '@/lib/prompts'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope } from '@/lib/owner'
import { extractDocxWithMedia, extractTextFromPDF } from '@/lib/docx-media'
import { extractTextFromImage, isImageUpload } from '@/lib/vision'
import type { AnswerSheetQuestionType, AnswerSheetQuestionGroup } from '@/lib/answer-sheet'
import { logger } from '@/lib/logger'
import { takeUploadFile } from '@/lib/upload'

/**
 * 从上传的试卷文档识别答题卡结构（题号 / 题型 / 选项数）
 *
 * 输入：multipart/form-data，字段 file（PDF / DOCX）
 * 输出：{ paper_name, subject, grade, groups: AnswerSheetQuestionGroup[] }
 *   groups 是按相邻同题型合并后的题组，前端可直接塞进新建表单
 */

interface ParsedQuestion {
  no: number
  type: AnswerSheetQuestionType
  options: string[]
}

interface ParseResult {
  paper_name?: string
  subject?: string
  grade?: string
  questions?: ParsedQuestion[]
}

const ALLOWED_TYPES: AnswerSheetQuestionType[] = ['single_choice', 'multi_choice', 'judge', 'fill_blank']

function isType(s: unknown): s is AnswerSheetQuestionType {
  return typeof s === 'string' && (ALLOWED_TYPES as string[]).includes(s)
}

/** 把扁平的 [{no, type, options}] 合并成连续区间的 question groups */
function groupQuestions(items: ParsedQuestion[]): AnswerSheetQuestionGroup[] {
  if (items.length === 0) return []
  const sorted = [...items].sort((a, b) => a.no - b.no)
  const groups: AnswerSheetQuestionGroup[] = []
  let cur: AnswerSheetQuestionGroup = {
    type: sorted[0].type,
    start_no: sorted[0].no,
    end_no: sorted[0].no,
    options: sorted[0].options,
  }
  for (let i = 1; i < sorted.length; i++) {
    const q = sorted[i]
    const sameType = q.type === cur.type
    const consecutive = q.no === cur.end_no + 1
    const sameOptions = JSON.stringify(q.options) === JSON.stringify(cur.options)
    if (sameType && consecutive && sameOptions) {
      cur.end_no = q.no
    } else {
      groups.push(cur)
      cur = { type: q.type, start_no: q.no, end_no: q.no, options: q.options }
    }
  }
  groups.push(cur)
  return groups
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

    const bytes = await file.arrayBuffer()
    let rawText: string
    if (isPDF) {
      rawText = await extractTextFromPDF(new Uint8Array(bytes))
    } else if (isImage) {
      rawText = await extractTextFromImage(Buffer.from(bytes).toString('base64'), file.type || 'image/png')
    } else {
      // 答题卡识别只关心题号 / 题型，所以图片 / 公式信息不重要；dirPrefix 用一次性的
      const result = await extractDocxWithMedia(Buffer.from(bytes), '_sheet_parse')
      rawText = result.rawText
    }

    if (!rawText.trim()) {
      return NextResponse.json({ error: '文档内容为空' }, { status: 400 })
    }
    if (rawText.length > 50000) rawText = rawText.slice(0, 50000)

    const prompt = buildAnswerSheetStructurePrompt(rawText)
    const result = await callAIJson<ParseResult>({
      prompt,
      system: '你是一位严谨的试卷分析助手，只识别题号 / 题型 / 选项数，不要编造。严格按 JSON 输出。',
      maxTokens: 8000,
      temperature: 0,
    })

    const rawQuestions = Array.isArray(result.questions) ? result.questions : []
    const cleaned: ParsedQuestion[] = []
    for (const q of rawQuestions) {
      if (!q || typeof q !== 'object') continue
      const no = typeof q.no === 'number' ? q.no : parseInt(String(q.no))
      if (!Number.isInteger(no) || no < 1) continue
      if (!isType(q.type)) continue
      let options = Array.isArray(q.options) ? q.options.filter(x => typeof x === 'string') : []
      if (q.type === 'judge') options = ['对', '错']
      if (q.type === 'fill_blank') options = []
      if ((q.type === 'single_choice' || q.type === 'multi_choice') && options.length === 0) {
        options = ['A', 'B', 'C', 'D']
      }
      cleaned.push({ no, type: q.type, options })
    }
    // 去重保留首次出现
    const seen = new Set<number>()
    const unique = cleaned.filter(q => (seen.has(q.no) ? false : (seen.add(q.no), true)))

    const groups = groupQuestions(unique)

    return NextResponse.json({
      paper_name: typeof result.paper_name === 'string' ? result.paper_name : '',
      subject: typeof result.subject === 'string' ? result.subject : '',
      grade: typeof result.grade === 'string' ? result.grade : '',
      groups,
      total: unique.length,
    })
  } catch (err) {
    logger.error('[answer-sheets/parse-document]', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
