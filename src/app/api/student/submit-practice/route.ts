import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getStudentSession } from '@/lib/student-session'
import { isBlankAnswerCorrect, normalizeChoiceAnswer } from '@/lib/answer-normalize'

// security: 此前匿名也能用任意 answer_id 提交练习并写库（IDOR + 数据污染）。
// 现在要求 student_session，且 answer_id 必须属于该学生自己的 submission。
export async function POST(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const { answer_id, answers } = await req.json()
  const answerId = Number(answer_id)
  if (!Number.isInteger(answerId) || answerId <= 0 || !Array.isArray(answers)) {
    return NextResponse.json({ error: '缺少参数' }, { status: 400 })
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

  // 查练习题
  const questions = db.prepare('SELECT * FROM practice_questions WHERE answer_id = ? ORDER BY order_index').all(answerId) as Record<string, unknown>[]
  if (questions.length === 0) {
    return NextResponse.json({ error: '练习题不存在，请先生成' }, { status: 404 })
  }

  // 逐题批改
  const details: { question_id: number; student_answer: string; is_correct: boolean; standard_answer: string; explanation: string }[] = []
  let correctCount = 0

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i]
    const studentAnswer = (answers[i] || '').trim()
    const standardAnswer = (q.standard_answer as string).trim()
    const acceptableAnswers = (q.acceptable_answers as string || '').trim()

    // 统一调用 src/lib/answer-normalize.ts 的 helper，与 objective_homeworks / 答题卡判分对齐：
    // 单选大小写、首尾全角/半角空格、填空全角空格 / 大小写差异都能命中。
    let isCorrect = false
    if (q.question_type === 'choice') {
      isCorrect = !!studentAnswer
        && normalizeChoiceAnswer(studentAnswer) === normalizeChoiceAnswer(standardAnswer)
    } else {
      // 填空题：兼容 {1,2,3} 和 {1, 2, 3}；acceptable_answers 用 | 分隔
      const acceptableList = acceptableAnswers.split('|').map((s: string) => s.trim()).filter(Boolean)
      isCorrect = isBlankAnswerCorrect(studentAnswer, standardAnswer, acceptableList)
    }

    if (isCorrect) correctCount++

    details.push({
      question_id: q.id as number,
      student_answer: studentAnswer,
      is_correct: isCorrect,
      standard_answer: standardAnswer,
      explanation: (q.explanation as string) || '',
    })
  }

  // 保存作答记录
  db.prepare(`
    INSERT INTO practice_attempts (answer_id, student_answer_1, student_answer_2, student_answer_3, correct_count, total_count, details)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    answerId,
    answers[0] || '',
    answers[1] || '',
    answers[2] || '',
    correctCount,
    questions.length,
    JSON.stringify(details)
  )

  return NextResponse.json({
    correct_count: correctCount,
    total_count: questions.length,
    details,
  })
}
