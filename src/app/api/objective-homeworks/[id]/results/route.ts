import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { getStudentSession } from '@/lib/student-session'
import { getParentSession } from '@/lib/parent-session'

// GET: 提交结果统计
// security: 此前匿名也能读全班成绩 (IDOR)。现在按身份分流：
//  - 教师 session：owner 必须匹配（admin 跳过），返回全班完整统计
//  - 学生 session：仅返回自己那一条 submission
//  - 家长 session（?parent_token=...）：仅返回该家长绑定学生的那一条
//  - 都没有：401
//
// 返回结构：
//  - 教师视角：{ summary, students[], unsubmittedStudents, perQuestion, topWrongQuestions, weakKnowledgePoints }
//  - 学生 / 家长视角：{ my_submission, questions[] }
//    其中 my_submission 为 null 表示还没提交；详细字段含 details（按题答题流水）。
//    刻意不返回 avg_score / max_score / submitted_count 等聚合字段，避免 UI 误把单条
//    数据当成全班统计展示。
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { id } = params

  const hwOwner = db.prepare('SELECT owner_teacher_id, class_id FROM objective_homeworks WHERE id = ?').get(id) as { owner_teacher_id?: number | null; class_id?: number | null } | undefined
  if (!hwOwner) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }

  const currentUser = await getCurrentUser()
  const studentSession = currentUser ? null : await getStudentSession(req)
  const parentToken = req.nextUrl.searchParams.get('parent_token') || ''
  const parentSession = currentUser || studentSession ? null : (parentToken ? getParentSession(parentToken) : null)

  if (!currentUser && !studentSession && !parentSession) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 })
  }

  // 教师视角：owner 校验
  if (currentUser && !currentUser.is_admin && hwOwner.owner_teacher_id != null && hwOwner.owner_teacher_id !== currentUser.id) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }

  // 计算筛选条件：教师全班；学生/家长只看自己那条。
  // 旧版「OR (student_id IS NULL AND student_name = ?)」兜底已删除，避免重名学生通过孤儿
  // 提交行互相读到对方成绩。
  const scopeStudentId = studentSession?.student_id ?? parentSession?.student_id ?? null

  let studentsSql = `
    SELECT s.id, s.student_name, s.total_score, s.max_score, s.submitted_at,
      (SELECT COUNT(*) FROM objective_answers a WHERE a.submission_id = s.id AND a.is_correct = 1) AS correct_count,
      (SELECT COUNT(*) FROM objective_answers a WHERE a.submission_id = s.id) AS total_count
    FROM objective_submissions s
    WHERE s.homework_id = ?`
  const studentsParams: (string | number)[] = [id]
  if (scopeStudentId != null) {
    studentsSql += ` AND s.student_id = ?`
    studentsParams.push(scopeStudentId)
  }
  studentsSql += ` ORDER BY s.submitted_at DESC`

  const students = db.prepare(studentsSql).all(...studentsParams) as Record<string, unknown>[]

  // 每个学生的答题详情：用 submission_id IN (...) 做限定，配合上面的 scope
  const subIds = students.map(s => s.id as number)
  const studentDetails: Record<number, Record<string, unknown>[]> = {}
  if (subIds.length > 0) {
    const placeholders = subIds.map(() => '?').join(',')
    const allAnswers = db.prepare(`
      SELECT a.*, q.question_text, q.question_type, q.options, q.explanation
      FROM objective_answers a
      JOIN objective_questions q ON q.id = a.question_id
      WHERE a.submission_id IN (${placeholders})
      ORDER BY q.order_index
    `).all(...subIds) as Record<string, unknown>[]

    for (const a of allAnswers) {
      const sid = a.submission_id as number
      if (!studentDetails[sid]) studentDetails[sid] = []
      studentDetails[sid].push(a)
    }
  }

  // 学生 / 家长视角：只返回自己那一条；
  // 不再回传任何聚合字段（avg_score / max_score / submitted_count / avg_accuracy），
  // 避免前端把单条数据误显示成全班统计。
  if (studentSession || parentSession) {
    const mine = students[0] || null
    const my_submission = mine
      ? { ...mine, details: studentDetails[mine.id as number] || [] }
      : null
    return NextResponse.json({
      my_submission,
      questions: [],
    })
  }

  // ── 以下：教师视角完整统计 ──

  // 汇总统计
  const submittedCount = students.length
  let avgScore = 0, maxScore = 0, minScore = 0, avgAccuracy = 0
  if (submittedCount > 0) {
    const scores = students.map(s => s.total_score as number)
    avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / submittedCount * 10) / 10
    maxScore = Math.max(...scores)
    minScore = Math.min(...scores)
    const totalCorrect = students.reduce((sum, s) => sum + (s.correct_count as number), 0)
    const totalQuestions = students.reduce((sum, s) => sum + (s.total_count as number), 0)
    avgAccuracy = totalQuestions > 0 ? Math.round(100 * totalCorrect / totalQuestions * 10) / 10 : 0
  }

  // 每题统计
  const perQuestion = db.prepare(`
    SELECT q.id, q.question_text, q.question_type, q.knowledge_point, q.standard_answer, q.score, q.order_index,
      COUNT(*) AS total,
      SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) AS correct_count,
      SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count,
      ROUND(100.0 * SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(*), 1) AS accuracy
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    WHERE a.submission_id IN (SELECT id FROM objective_submissions WHERE homework_id = ?)
    GROUP BY q.id
    ORDER BY q.order_index
  `).all(id)

  // 高频错题（按错误人数排序）
  const topWrongQuestions = db.prepare(`
    SELECT q.id, q.question_text, q.question_type, q.knowledge_point, q.standard_answer, q.order_index,
      COUNT(*) AS total,
      SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count,
      ROUND(100.0 * SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) / COUNT(*), 1) AS wrong_rate
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    WHERE a.submission_id IN (SELECT id FROM objective_submissions WHERE homework_id = ?)
    GROUP BY q.id
    HAVING wrong_count > 0
    ORDER BY wrong_count DESC
  `).all(id)

  // 薄弱知识点（按错误率排序，含涉及学生数和题目数）
  const weakKnowledgePoints = db.prepare(`
    SELECT a.knowledge_point,
      COUNT(*) AS total,
      SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) AS wrong_count,
      ROUND(100.0 * SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) / COUNT(*), 1) AS wrong_rate,
      COUNT(DISTINCT a.submission_id) AS student_count,
      COUNT(DISTINCT a.question_id) AS question_count
    FROM objective_answers a
    WHERE a.submission_id IN (SELECT id FROM objective_submissions WHERE homework_id = ?)
      AND a.knowledge_point != ''
    GROUP BY a.knowledge_point
    HAVING wrong_count > 0
    ORDER BY wrong_rate DESC
  `).all(id)

  // 获取班级学生列表（用于显示未提交学生）
  let classStudents: { name: string }[] = []
  if (hwOwner.class_id) {
    classStudents = db.prepare('SELECT name FROM students WHERE class_id = ? ORDER BY name').all(hwOwner.class_id) as { name: string }[]
  }

  const submittedNames = new Set(students.map(s => s.student_name as string))
  const unsubmittedStudents = classStudents.filter(s => !submittedNames.has(s.name))

  return NextResponse.json({
    summary: {
      submitted_count: submittedCount,
      avg_score: avgScore,
      max_score: maxScore,
      min_score: minScore,
      avg_accuracy: avgAccuracy,
    },
    students: students.map(s => ({
      ...s,
      details: studentDetails[s.id as number] || [],
    })),
    unsubmittedStudents,
    perQuestion,
    topWrongQuestions,
    weakKnowledgePoints,
  })
}
