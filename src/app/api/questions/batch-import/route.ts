import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { buildObjectiveParsePrompt } from '@/lib/prompts'
import { callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope } from '@/lib/owner'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { logger } from '@/lib/logger'

// POST: 批量导入题目（文本粘贴 + AI 解析）
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { text, mode } = body as { text: string; mode: 'parse' | 'confirm' }

    // confirm 模式只携带已解析好的 questions[] 数组，不需要 text，
    // 之前的统一校验会把 confirm 也卡 400，这里收紧到 parse 模式。
    if (mode === 'parse' && !text) {
      return NextResponse.json({ error: '请输入题目文本' }, { status: 400 })
    }

    if (mode === 'confirm') {
      // 直接确认导入（已解析的题目）
      const questions = body.questions as {
        question_type: string; question_text: string; options: string[];
        standard_answer: string; explanation: string; knowledge_point: string; score: number
      }[]

      if (!questions || questions.length === 0) {
        return NextResponse.json({ error: '没有要导入的题目' }, { status: 400 })
      }

      let success = 0
      const errors: string[] = []

      // Bug 7 fix: 写入 questions 题库表（owner_teacher_id 隔离），而非 objective_questions
      // objective_questions 是作业题（FK 到 objective_homeworks），与题库列表 /api/questions 不通。
      const insertQ = db.prepare(`
        INSERT INTO questions (subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors, status, owner_teacher_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 'active', ?)
      `)

      const { subject, grade, difficulty } = body as { subject?: string; grade?: string; difficulty?: number }

      // 入库前一律 sanitize：教师粘贴的文本经 AI 解析后可能含 `[公式]` / `[公式N]` 残留
      const sanitizedQuestions = questions.map(q => deepSanitizeFormula(q))

      for (const q of sanitizedQuestions) {
        try {
          if (!q.question_text || !q.standard_answer) {
            errors.push(`题目 "${q.question_text?.slice(0, 20) || '未知'}" 缺少题干或答案`)
            continue
          }
          if (q.question_type === 'choice' && (!q.options || q.options.length < 2)) {
            errors.push(`选择题 "${q.question_text.slice(0, 20)}" 选项不足`)
            continue
          }

          // 客观题专有字段（options / explanation / question_type）合入 question_text，
          // 使题库 UI（主观题表）仍可读到完整题面与解析。
          const opts = Array.isArray(q.options) ? q.options : []
          const optionsText = q.question_type === 'choice' && opts.length > 0
            ? '\n' + opts.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n')
            : ''
          const questionText = q.question_text + optionsText

          const gradingCriteria = q.question_type === 'choice'
            ? '选择正确答案得分'
            : '答案正确得分'
          const gradingWithExplain = q.explanation
            ? `${gradingCriteria}；解析：${q.explanation}`
            : gradingCriteria

          insertQ.run(
            subject || '',
            grade || '',
            q.knowledge_point || '',
            questionText,
            q.standard_answer,
            gradingWithExplain,
            difficulty || 3,
            scope.teacherId,
          )
          success++
        } catch (err: unknown) {
          errors.push(`导入失败: ${err instanceof Error ? err.message : '未知错误'}`)
        }
      }

      return NextResponse.json({ success, failed: errors.length, errors })
    }

    // mode === 'parse': AI 解析
    const prompt = buildObjectiveParsePrompt(text)
    const aiResponse = await callAIText({
      prompt,
      system: '你是一位专业的教培机构老师，擅长解析题目。请严格按照要求的 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.2,
      json: true,
    })

    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(aiResponse)
    } catch {
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/)
      if (!jsonMatch) throw new Error('AI 返回格式错误')
      parsed = JSON.parse(jsonMatch[0])
    }

    const questions = parsed.questions || parsed.items || []
    return NextResponse.json({ questions })
  } catch (error: unknown) {
    logger.error('批量导入错误:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}
