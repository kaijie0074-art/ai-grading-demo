import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { generateWrongAnalysis } from '@/lib/ai'
import { upsertNotification } from '@/lib/notifications'
import { getStudentSession } from '@/lib/student-session'
import {
  isBlankAnswerCorrect,
  normalizeChoiceAnswer,
} from '@/lib/answer-normalize'

// POST: 学生提交答案 + 自动批改
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { id } = params

  // security: 学生身份必须来自 student_session cookie，不再信 body 里的 student_name
  const session = await getStudentSession(req)
  if (!session) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 })
  }

  const body = await req.json().catch(() => ({}))
  const { answers } = body as { answers?: Record<string, string> }

  if (!answers || typeof answers !== 'object') {
    return NextResponse.json({ error: '缺少答案' }, { status: 400 })
  }

  const studentId = session.student_id
  const studentName = session.student_name

  const hw = db.prepare('SELECT * FROM objective_homeworks WHERE id = ?').get(id) as Record<string, unknown> | undefined
  if (!hw) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }

  // 学生只能提交自己班级的作业
  if (session.class_id != null && hw.class_id != null && hw.class_id !== session.class_id) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }

  // V2.3: 检查作业状态和截止时间
  if (hw.status === 'draft') {
    return NextResponse.json({ error: '作业尚未发布' }, { status: 400 })
  }
  if (hw.status === 'closed') {
    return NextResponse.json({ error: '作业已关闭' }, { status: 400 })
  }
  if (hw.deadline) {
    const deadline = new Date(hw.deadline as string)
    if (new Date() > deadline) {
      return NextResponse.json({ error: '作业已截止' }, { status: 400 })
    }
  }

  // 检查是否已提交过：严格按 student_id 比对。
  // 旧版回退 student_name 的兜底分支会让重名学生（跨班同名）只要碰到 student_id=NULL 的孤儿行
  // 就能相互读到对方提交（=「姓名身份」漏洞回流），故此处不再使用 OR (student_id IS NULL AND student_name = ?)。
  const existingSub = db.prepare(
    `SELECT id, total_score, max_score FROM objective_submissions
     WHERE homework_id = ? AND student_id = ?`
  ).get(id, studentId) as { id: number; total_score: number; max_score: number } | undefined

  if (existingSub) {
    const existingAnswers = db.prepare(
      'SELECT id, question_id, is_correct FROM objective_answers WHERE submission_id = ?'
    ).all(existingSub.id) as { id: number; question_id: number; is_correct: number }[]
    const existingAnswerIdMap: Record<number, number> = {}
    for (const a of existingAnswers) {
      existingAnswerIdMap[a.question_id] = a.id
    }
    return NextResponse.json({
      submission_id: existingSub.id,
      total_score: existingSub.total_score,
      max_score: existingSub.max_score,
      already_submitted: true,
      answer_id_map: existingAnswerIdMap,
    })
  }

  const questions = db.prepare('SELECT * FROM objective_questions WHERE homework_id = ? ORDER BY order_index').all(id) as Record<string, unknown>[]
  if (questions.length === 0) {
    return NextResponse.json({ error: '作业没有题目' }, { status: 400 })
  }

  let totalScore = 0
  let maxScore = 0
  const details: { question_id: number; student_answer: string; is_correct: boolean; score: number; standard_answer: string; knowledge_point: string }[] = []

  for (const q of questions) {
    const qId = q.id as number
    const studentAnswer = (answers[String(qId)] || '').trim()
    const standardAnswer = (q.standard_answer as string).trim()
    const qType = q.question_type as string
    const qScore = q.score as number
    maxScore += qScore

    let isCorrect = false

    if (qType === 'choice') {
      // 单选 / 判断：归一化为大写半角，避免 AI 识别 'a' vs 标答 'A' 之类误判
      isCorrect = !!studentAnswer && normalizeChoiceAnswer(studentAnswer) === normalizeChoiceAnswer(standardAnswer)
    } else {
      // 填空：统一调用 normalizeBlankAnswer（去空格 / 全角→半角 / 小写）
      // 不再用裸 === 比较，避免学生答案带全角空格或大小写差异被误判
      const acceptableStr = (q.acceptable_answers as string) || ''
      const acceptableList = acceptableStr.split('|').map(s => s.trim()).filter(Boolean)
      isCorrect = isBlankAnswerCorrect(studentAnswer, standardAnswer, acceptableList)
    }

    const earnedScore = isCorrect ? qScore : 0
    totalScore += earnedScore

    details.push({
      question_id: qId,
      student_answer: studentAnswer,
      is_correct: isCorrect,
      score: earnedScore,
      standard_answer: standardAnswer,
      knowledge_point: (q.knowledge_point as string) || '',
    })
  }

  // 提交 + 逐题答案在同一个事务中完成，避免出现空 submission，
  // 同时事务的 BEGIN IMMEDIATE 锁能消除两次点击的 race condition。
  const insertSubmission = db.prepare(`
    INSERT INTO objective_submissions (homework_id, student_id, student_name, total_score, max_score)
    VALUES (?, ?, ?, ?, ?)
  `)
  const insertAnswer = db.prepare(`
    INSERT INTO objective_answers (submission_id, question_id, student_answer, is_correct, score, standard_answer, knowledge_point)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  const persist = db.transaction((items: typeof details): number | bigint => {
    // 进入事务后重查一次，防止并发提交：两次请求都通过外层 existingSub 检查的情况
    // 同样只按 student_id 严格比对（与外层 existingSub 一致）
    const dup = db.prepare(
      `SELECT id FROM objective_submissions
       WHERE homework_id = ? AND student_id = ?`
    ).get(id, studentId) as { id: number } | undefined
    if (dup) return dup.id

    const subRes = insertSubmission.run(id, studentId, studentName, totalScore, maxScore)
    for (const d of items) {
      insertAnswer.run(subRes.lastInsertRowid, d.question_id, d.student_answer, d.is_correct ? 1 : 0, d.score, d.standard_answer, d.knowledge_point)
    }
    return subRes.lastInsertRowid
  })
  const submissionId = persist(details)

  // item 10: 提交成功后清除该作业的服务端答题草稿（严格按 student_id）
  try {
    db.prepare(
      `DELETE FROM homework_drafts
       WHERE homework_id = ? AND student_id = ?`
    ).run(id, studentId)
  } catch {
    /* 草稿清理失败不影响提交 */
  }

  // item 2: 给作业归属教师发一条站内通知（计数型，反复提交只更新汇总，不刷屏）
  try {
    const ownerId = hw.owner_teacher_id as number | null
    if (ownerId) {
      const cnt = (db.prepare('SELECT COUNT(*) as c FROM objective_submissions WHERE homework_id = ?').get(id) as { c: number }).c
      upsertNotification({
        teacherId: ownerId,
        type: 'submission',
        title: `《${hw.title as string}》收到学生提交`,
        body: cnt > 1 ? `${studentName} 等 ${cnt} 名学生已提交` : `${studentName} 已提交`,
        link: `/objective-homeworks/${id}`,
        relatedType: 'homework',
        relatedId: Number(id),
      })
    }
  } catch {
    /* 通知为旁路，失败不影响提交 */
  }

  // 查询插入的答案 ID，用于学生端错题分析
  const insertedAnswers = db.prepare('SELECT id, question_id, is_correct FROM objective_answers WHERE submission_id = ?').all(submissionId) as { id: number; question_id: number; is_correct: number }[]
  const answerIdMap: Record<number, number> = {}
  for (const a of insertedAnswers) {
    answerIdMap[a.question_id] = a.id
  }

  // 自动生成错题分析：分批并发，避免一次性几十题打爆 AI 速率限制
  const wrongAnswerIds = insertedAnswers.filter(a => a.is_correct === 0).map(a => a.id)
  const analysesMap: Record<number, Record<string, unknown>> = {}
  const CONCURRENCY = 3
  for (let i = 0; i < wrongAnswerIds.length; i += CONCURRENCY) {
    const batch = wrongAnswerIds.slice(i, i + CONCURRENCY)
    const results = await Promise.all(batch.map(id => generateWrongAnalysis(id)))
    for (let j = 0; j < batch.length; j++) {
      if (results[j]) analysesMap[batch[j]] = results[j]!
    }
  }

  return NextResponse.json({
    submission_id: submissionId,
    total_score: totalScore,
    max_score: maxScore,
    details,
    answer_id_map: answerIdMap,
    analyses: analysesMap,
  })
}
