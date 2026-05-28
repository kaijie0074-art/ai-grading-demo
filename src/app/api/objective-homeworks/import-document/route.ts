import { NextResponse } from 'next/server'
import { requireOwnerScope } from '@/lib/owner'
import { buildObjectiveParsePrompt } from '@/lib/prompts'
import { parseAIJson, callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { inferEquationsInText } from '@/lib/infer-equations'
import { extractDocxWithMedia, extractTextFromPDF, inlineImagePlaceholders } from '@/lib/docx-media'
import { extractTextFromImage, isImageUpload } from '@/lib/vision'
import { logger } from '@/lib/logger'
import { takeUploadFile } from '@/lib/upload'

interface ParsedQuestion {
  question_type: string
  question_text: string
  options: string[]
  standard_answer: string
  acceptable_answers: string
  knowledge_point: string
  explanation: string
  score: number
}

interface ParseResult {
  questions: ParsedQuestion[]
}

/** 兜底：按对象切片救题。explanation 里夹杂 LLM 思考过程时整体 JSON 会坏，但好题仍可单独解析。 */
function salvageObjectiveQuestions(raw: string): ParsedQuestion[] {
  const out: ParsedQuestion[] = []
  const flat = raw.replace(/[\n\r\t]+/g, ' ')
  // 每道题对象至少含 question_type / question_text 字段
  const re = /\{[^{}]*"question_text"[^{}]*(?:"options"\s*:\s*\[[^\]]*\])?[^{}]*\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(flat)) !== null) {
    try {
      const o = JSON.parse(m[0])
      if (o && typeof o === 'object' && o.question_text) {
        out.push({
          question_type: o.question_type || 'choice',
          question_text: o.question_text || '',
          options: Array.isArray(o.options) ? o.options : [],
          standard_answer: o.standard_answer || '',
          acceptable_answers: o.acceptable_answers || '',
          knowledge_point: o.knowledge_point || '',
          explanation: typeof o.explanation === 'string' ? o.explanation.slice(0, 500) : '',
          score: typeof o.score === 'number' ? o.score : 5,
        })
      }
    } catch { /* 单题失败跳过 */ }
  }
  return out
}

async function parseObjectiveQuestions(prompt: string): Promise<ParseResult> {
  const raw = await callAIText({
    prompt,
    system: '你是一位专业的教培机构老师，擅长从文档中提取客观题。严格按 JSON 输出，不要 markdown 标记，所有字符串内的双引号要转义。',
    maxTokens: 16000,
    temperature: 0.1,
    json: true,
  })
  try {
    return parseAIJson<ParseResult>(raw)
  } catch {
    const salvaged = salvageObjectiveQuestions(raw)
    if (salvaged.length === 0) throw new Error('AI 返回的 JSON 无法解析，且无法救回任何题目')
    logger.warn(`[import-document] JSON 解析失败，按对象切片救回 ${salvaged.length} 道题`)
    return { questions: salvaged }
  }
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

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
    const buffer = Buffer.from(bytes)

    let rawText: string
    let imagesBaseUrl: string | null = null
    let imgExtMap: Record<number, string> = {}
    let eqMap: Record<number, string> = {}
    let parseWarnings: string[] = []

    if (isPDF) {
      rawText = await extractTextFromPDF(new Uint8Array(bytes))
      // PDF 暂不支持图片提取，rawText 里没有 [图片N] 占位符
    } else if (isImage) {
      // 图片识别模式：vision 模型转写图片为文本
      rawText = await extractTextFromImage(buffer.toString('base64'), file.type || 'image/png')
    } else {
      const result = await extractDocxWithMedia(buffer, 'objective')
      rawText = result.rawText
      imagesBaseUrl = result.imagesBaseUrl
      imgExtMap = result.imgExtMap
      eqMap = result.eqMap
      parseWarnings = result.warnings || []
    }

    if (!rawText.trim()) {
      return NextResponse.json({ error: '文档内容为空，无法提取文本' }, { status: 400 })
    }
    if (rawText.length > 50000) rawText = rawText.slice(0, 50000)

    // [图片N] / [公式N] → markdown 图片，让题目自包含（公式优先用 wmf2gd 转出来的 PNG）
    rawText = inlineImagePlaceholders(rawText, imagesBaseUrl, imgExtMap, eqMap)

    // 若仍有 [公式N] 占位符（wmf2gd 转失败的），最后兜底走一次 AI 推断
    if (rawText.includes('[公式')) {
      try {
        const inferred = await inferEquationsInText(rawText)
        rawText = inferred.rawText
      } catch (e) {
        logger.warn('[import-document] 公式推断兜底失败，保留占位符:', e)
      }
    }

    const prompt = buildObjectiveParsePrompt(rawText)
    const result = await parseObjectiveQuestions(prompt)

    return NextResponse.json({ questions: result.questions || [], imagesBaseUrl, warnings: parseWarnings })
  } catch (error: unknown) {
    logger.error('文档解析错误:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}
