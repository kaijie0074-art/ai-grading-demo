import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { parseAIJson, callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope } from '@/lib/owner'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { logger } from '@/lib/logger'

// POST: AI 生成题目
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { subject, grade, knowledge_point, question_type, count, difficulty, mode } = body as {
      subject: string; grade: string; knowledge_point: string
      question_type: string; count: number; difficulty: number; mode: 'generate' | 'confirm'
    }

    if (mode === 'confirm') {
      // 确认导入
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
      const insertQ = db.prepare(`
        INSERT INTO questions (subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors, status, owner_teacher_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 'active', ?)
      `)

      const sanitizedConfirmQs = questions.map(q => deepSanitizeFormula(q))
      for (const q of sanitizedConfirmQs) {
        try {
          if (!q.question_text || !q.standard_answer) {
            errors.push(`题目缺少题干或答案`)
            continue
          }

          // 客观题专有字段（options / explanation / question_type）合入题面与评分标准
          const opts = Array.isArray(q.options) ? q.options : []
          const optionsText = q.question_type === 'choice' && opts.length > 0
            ? '\n' + opts.map((opt, i) => `${String.fromCharCode(65 + i)}. ${opt}`).join('\n')
            : ''
          const questionText = q.question_text + optionsText

          const gradingCriteria = q.question_type === 'choice' ? '选择正确答案得分' : '答案正确得分'
          const gradingWithExplain = q.explanation
            ? `${gradingCriteria}；解析：${q.explanation}`
            : gradingCriteria

          insertQ.run(
            subject || '',
            grade || '',
            q.knowledge_point || knowledge_point || '',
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

    // mode === 'generate': AI 生成
    if (!knowledge_point || !question_type || !count) {
      return NextResponse.json({ error: '请填写知识点、题型和数量' }, { status: 400 })
    }

    const prompt = `请为以下条件生成 ${count} 道客观题：

# 出题条件
- 学科：${subject || '数学'}
- 年级：${grade || '不限'}
- 知识点：${knowledge_point}
- 题型：${question_type === 'choice' ? '选择题' : '填空题'}
- 数量：${count}
- 难度：${difficulty || 3}/5

# 输出要求
- 选择题必须有 A/B/C/D 四个选项
- 每题必须有标准答案
- 每题必须有解析
- 只出选择题或填空题

# 输出格式
请严格输出 JSON：
{
  "questions": [
    {
      "questionType": "${question_type}",
      "questionText": "题目内容",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "standardAnswer": "A",
      "explanation": "解析内容",
      "knowledgePoint": "${knowledge_point}",
      "difficulty": ${difficulty || 3},
      "score": 5
    }
  ]
}`

    const aiResponse = await callAIText({
      prompt,
      system: '你是一位专业的教培机构老师，擅长出题。请严格按照要求的 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.3,
      json: true,
    })

    let parsed: Record<string, unknown>
    try {
      parsed = parseAIJson(aiResponse)
    } catch {
      const jsonMatch = aiResponse.match(/\{[\s\S]*\}/)
      if (!jsonMatch) throw new Error('AI 返回格式错误')
      parsed = parseAIJson(jsonMatch[0])
    }

    const questions = (parsed.questions as Record<string, unknown>[] || []).map(q => ({
      question_type: q.questionType || question_type,
      question_text: q.questionText || '',
      options: q.options || [],
      standard_answer: q.standardAnswer || '',
      explanation: q.explanation || '',
      knowledge_point: q.knowledgePoint || knowledge_point,
      score: q.score || 5,
      difficulty: q.difficulty || difficulty || 3,
    }))

    // AI 生成阶段 sanitize：避免 AI 输出里残留 [公式] / [公式N] 流到前端 / 后续 confirm 入库
    return NextResponse.json({ questions: deepSanitizeFormula(questions) })
  } catch (error: unknown) {
    logger.error('AI 生成题目错误:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}
