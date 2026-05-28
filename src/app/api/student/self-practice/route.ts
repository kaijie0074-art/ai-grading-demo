import { NextRequest, NextResponse } from 'next/server'
import { buildKpPracticePrompt } from '@/lib/prompts'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { getStudentSession } from '@/lib/student-session'

// 学生自主练习：按知识点即时生成练习题（不依赖某道错题，不落库——练习是一次性的）
// security: 加 session 校验，防匿名烧 AI 额度。
export const maxDuration = 300

export async function POST(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const body = (await req.json().catch(() => ({}))) as { knowledge_point?: string }
  const kp = typeof body.knowledge_point === 'string' ? body.knowledge_point.trim() : ''
  if (!kp) {
    return NextResponse.json({ error: '缺少知识点' }, { status: 400 })
  }

  let result: Record<string, unknown>
  try {
    result = await callAIJson({
      prompt: buildKpPracticePrompt(kp),
      system: '你是一位专业的教培机构老师，擅长出题。请严格按要求的 JSON 格式输出。',
      maxTokens: 4000,
      temperature: 0.4,
    })
  } catch (err: unknown) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }

  const raw = (result.questions || []) as Record<string, unknown>[]
  const questions = raw.map((q, i) => ({
    id: i,
    question_type: (q.questionType as string) || 'choice',
    question_text: (q.questionText as string) || '',
    options: JSON.stringify(q.options || []),
    standard_answer: String(q.standardAnswer ?? ''),
    acceptable_answers: String(q.acceptableAnswers ?? ''),
    explanation: (q.explanation as string) || '',
    knowledge_point: kp,
  }))
  if (questions.length === 0) {
    return NextResponse.json({ error: '暂时没能生成练习题，请稍后再试' }, { status: 500 })
  }
  // sanitize：AI 输出可能含 [公式] / [公式N] 占位，给学生看之前清掉
  return NextResponse.json({ questions: deepSanitizeFormula(questions) })
}
