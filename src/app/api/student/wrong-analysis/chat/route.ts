import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { buildWrongAnalysisChatPrompt } from '@/lib/prompts'
import { friendlyAIError } from '@/lib/ai-error'
import { callAIText } from '@/lib/ai'
import { logger } from '@/lib/logger'
import { getStudentSession } from '@/lib/student-session'

// 单错题对话上限
const MAX_TOTAL_MESSAGES = 50
// 发给 AI 的上下文窗口最近 N 条（5 user + 5 assistant）
const CONTEXT_WINDOW = 10

interface ChatRow {
  id: number
  answer_id: number
  role: string
  content: string
  created_at: string
}

interface AnswerWithQuestionRow {
  id: number
  student_answer: string
  standard_answer: string
  knowledge_point: string
  question_text: string
  question_type: string
  options: string
  sub_student_id: number | null
  sub_student_name: string
}

interface AnalysisRow {
  test_point: string
  correct_thinking: string
  mistake_reason: string
  problem_reflected: string
  study_suggestion: string
}

// security: 此前 GET/POST 都未鉴权 + 不校验归属，任意 answer_id 可读他人错题对话或代他人提问。
// 现在两端都要 student_session + answer 必须属于该学生。
function assertOwnsAnswer(answerId: number, studentId: number):
  | { ok: true; answer: AnswerWithQuestionRow }
  | { ok: false; response: NextResponse } {
  // 严格按 student_id 比对。旧版 student_name 兜底分支已移除（重名学生互读隐患）。
  const answer = db.prepare(`
    SELECT a.id, a.student_answer, a.standard_answer, a.knowledge_point,
           q.question_text, q.question_type, q.options,
           os.student_id AS sub_student_id, os.student_name AS sub_student_name
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    JOIN objective_submissions os ON os.id = a.submission_id
    WHERE a.id = ?
  `).get(answerId) as AnswerWithQuestionRow | undefined
  if (!answer) {
    return { ok: false, response: NextResponse.json({ error: '错题不存在' }, { status: 404 }) }
  }
  if (answer.sub_student_id == null || answer.sub_student_id !== studentId) {
    return { ok: false, response: NextResponse.json({ error: '错题不存在' }, { status: 404 }) }
  }
  return { ok: true, answer }
}

// ── GET：拉取某错题的对话历史，按 id 升序 ──
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function GET(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const answerIdStr = req.nextUrl.searchParams.get('answer_id')
  const answerId = Number(answerIdStr)
  if (!answerIdStr || !Number.isInteger(answerId) || answerId <= 0) {
    return NextResponse.json({ error: '缺少或无效的 answer_id' }, { status: 400 })
  }

  const own = assertOwnsAnswer(answerId, session.student_id)
  if (!own.ok) return own.response

  const rows = db.prepare(`
    SELECT id, role, content, created_at
    FROM wrong_question_chat
    WHERE answer_id = ?
    ORDER BY id ASC
  `).all(answerId) as Omit<ChatRow, 'answer_id'>[]

  return NextResponse.json({ messages: rows })
}

// ── POST：发送新问题，拼上下文调 AI，落库两条消息 ──
export async function POST(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  let body: { answer_id?: unknown; question?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: '请求体格式错误' }, { status: 400 })
  }

  const answerId = Number(body.answer_id)
  const rawQuestion = typeof body.question === 'string' ? body.question : ''
  const question = rawQuestion.trim()

  if (!Number.isInteger(answerId) || answerId <= 0) {
    return NextResponse.json({ error: '缺少或无效的 answer_id' }, { status: 400 })
  }
  if (!question) {
    return NextResponse.json({ error: '问题不能为空' }, { status: 400 })
  }
  if (question.length > 1000) {
    return NextResponse.json({ error: '单条问题不能超过 1000 字' }, { status: 400 })
  }

  // 1. 校验错题归属
  const own = assertOwnsAnswer(answerId, session.student_id)
  if (!own.ok) return own.response
  const answer = own.answer

  // 2. 校验对话总量上限：现有条数 < 50 才允许继续问
  const countRow = db.prepare('SELECT COUNT(*) as c FROM wrong_question_chat WHERE answer_id = ?').get(answerId) as { c: number }
  if (countRow.c >= MAX_TOTAL_MESSAGES) {
    return NextResponse.json({ error: `单道错题对话上限为 ${MAX_TOTAL_MESSAGES} 条，已达上限` }, { status: 400 })
  }

  // 3. 取原 AI 分析（可能不存在）
  const analysis = db.prepare(`
    SELECT test_point, correct_thinking, mistake_reason, problem_reflected, study_suggestion
    FROM wrong_question_analyses WHERE answer_id = ?
  `).get(answerId) as AnalysisRow | undefined

  // 4. 取最近 N 条历史，倒序拿出来再反转回正序，作为上下文窗口
  const recentDesc = db.prepare(`
    SELECT role, content FROM wrong_question_chat
    WHERE answer_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(answerId, CONTEXT_WINDOW) as { role: string; content: string }[]
  const history = recentDesc.reverse()

  // 5. 拼 prompt
  const prompt = buildWrongAnalysisChatPrompt({
    questionText: answer.question_text,
    questionType: answer.question_type,
    options: answer.options || '',
    studentAnswer: answer.student_answer || '',
    standardAnswer: answer.standard_answer,
    knowledgePoint: answer.knowledge_point || '',
    originalAnalysis: {
      testPoint: analysis?.test_point,
      correctThinking: analysis?.correct_thinking,
      mistakeReason: analysis?.mistake_reason,
      problemReflected: analysis?.problem_reflected,
      studySuggestion: analysis?.study_suggestion,
    },
    history,
    newQuestion: question,
  })

  // 6. 调 AI（统一走 callAIText：按 baseURL 自动选 Anthropic / OpenAI 协议）
  let assistantText = ''
  try {
    assistantText = await callAIText({
      prompt,
      system: '你是一位耐心的中小学学科辅导老师。',
      maxTokens: 800,
      temperature: 0.5,
    })
  } catch (err) {
    logger.error('[wrong-analysis/chat] AI 调用失败 answerId=' + answerId, err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }

  // 7. 落库：user + assistant 两条，事务化避免半写
  const insert = db.prepare(`
    INSERT INTO wrong_question_chat (answer_id, role, content)
    VALUES (?, ?, ?)
  `)
  const tx = db.transaction(() => {
    const userResult = insert.run(answerId, 'user', question)
    const assistantResult = insert.run(answerId, 'assistant', assistantText)
    return { userId: Number(userResult.lastInsertRowid), assistantId: Number(assistantResult.lastInsertRowid) }
  })
  const { userId, assistantId } = tx()

  const fetchOne = db.prepare('SELECT id, role, content, created_at FROM wrong_question_chat WHERE id = ?')
  const userMessage = fetchOne.get(userId)
  const assistantMessage = fetchOne.get(assistantId)

  return NextResponse.json({
    ok: true,
    user_message: userMessage,
    assistant_message: assistantMessage,
  })
}
