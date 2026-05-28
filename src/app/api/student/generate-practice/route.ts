import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { buildPracticeQuestionsPrompt } from '@/lib/prompts'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { getStudentSession } from '@/lib/student-session'

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

// security: 此前匿名也能用任意 answer_id 触发 AI 生成（IDOR + 写入 + 烧 AI 额度）。
// 现在要求 student_session，且 answer_id 必须属于该学生自己的 submission。
export async function POST(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const { answer_id } = await req.json().catch(() => ({}))
  const answerId = Number(answer_id)
  if (!Number.isInteger(answerId) || answerId <= 0) {
    return NextResponse.json({ error: '缺少或无效的 answer_id' }, { status: 400 })
  }

  // 归属校验：answer -> submission.student_id 必须等于 session.student_id
  const own = db.prepare(`
    SELECT os.student_id FROM objective_answers oa
    JOIN objective_submissions os ON os.id = oa.submission_id
    WHERE oa.id = ?
  `).get(answerId) as { student_id: number | null } | undefined
  if (!own) return NextResponse.json({ error: '答题记录不存在' }, { status: 404 })
  if (own.student_id == null || own.student_id !== session.student_id) {
    return NextResponse.json({ error: '答题记录不存在' }, { status: 404 })
  }

  // 查已有练习题
  const existing = db.prepare('SELECT * FROM practice_questions WHERE answer_id = ? ORDER BY order_index').all(answerId)
  if (existing.length > 0) {
    return NextResponse.json({ questions: existing })
  }

  // 查答题记录和题目信息
  const answer = db.prepare(`
    SELECT a.*, q.question_text, q.question_type, q.options, q.explanation, q.knowledge_point
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    WHERE a.id = ?
  `).get(answerId) as Record<string, unknown> | undefined

  if (!answer) {
    return NextResponse.json({ error: '答题记录不存在' }, { status: 404 })
  }

  const prompt = buildPracticeQuestionsPrompt(
    answer.question_text as string,
    answer.question_type as string,
    answer.options as string,
    answer.student_answer as string,
    answer.standard_answer as string,
    (answer.explanation as string) || '',
    (answer.knowledge_point as string) || ''
  )

  let result: Record<string, unknown>
  try {
    result = await callAIJson({
      prompt,
      system: '你是一位专业的教培机构老师，擅长生成同类练习题。请严格按照要求的 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.3,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }

  // sanitize：AI 输出可能含 [公式] / [公式N] 占位，入库前一律清掉
  const questions = deepSanitizeFormula((result.questions || []) as Record<string, unknown>[])

  // 批量插入
  const insert = db.prepare(`
    INSERT INTO practice_questions (answer_id, question_type, question_text, options, standard_answer, acceptable_answers, explanation, knowledge_point, difficulty, order_index)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  const insertMany = db.transaction((qs: Record<string, unknown>[]) => {
    for (const q of qs) {
      insert.run(
        answerId,
        q.questionType || 'choice',
        q.questionText || '',
        JSON.stringify(q.options || []),
        q.standardAnswer || '',
        q.acceptableAnswers || '',
        q.explanation || '',
        q.knowledgePoint || '',
        q.difficulty || 3,
        q.orderIndex || 0
      )
    }
  })
  insertMany(questions)

  const saved = db.prepare('SELECT * FROM practice_questions WHERE answer_id = ? ORDER BY order_index').all(answerId)
  return NextResponse.json({ questions: saved })
}
