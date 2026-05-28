import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { getStudentSession } from '@/lib/student-session'

// GET: 学生学习中心聚合数据
// security: 身份只信 student_session；旧版 class_id / student_name 来自 query 可任意伪造读他人学习中心。
export async function GET(req: NextRequest) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })
    const studentId = session.student_id
    const studentName = session.student_name
    const classId = session.class_id
    if (classId == null) {
      return NextResponse.json({ error: '当前账号未关联班级' }, { status: 400 })
    }

    // 1. 学生和班级信息
    const classInfo = db.prepare('SELECT id, name, subject, grade FROM classes WHERE id = ?').get(classId) as Record<string, unknown> | undefined
    if (!classInfo) {
      return NextResponse.json({ error: '未找到班级' }, { status: 404 })
    }

    const student = {
      name: studentName,
      class_name: classInfo.name as string,
      class_id: classInfo.id as number,
    }

    // 2. 作业列表
    const allHomeworks = db.prepare(`
      SELECT h.id, h.title, h.subject, h.description, h.status, h.deadline, h.published_at,
        (SELECT COUNT(*) FROM objective_questions q WHERE q.homework_id = h.id) AS question_count,
        (SELECT SUM(q.score) FROM objective_questions q WHERE q.homework_id = h.id) AS total_score
      FROM objective_homeworks h
      WHERE h.class_id = ? AND h.status = 'published'
      ORDER BY h.created_at DESC
    `).all(classId) as Record<string, unknown>[]

    // 已提交的作业ID —— 严格按 student_id
    const submittedRows = db.prepare(`
      SELECT homework_id, total_score, max_score, submitted_at
      FROM objective_submissions
      WHERE student_id = ?
    `).all(studentId) as { homework_id: number; total_score: number; max_score: number; submitted_at: string }[]

    const submittedMap = new Map<number, { total_score: number; max_score: number; submitted_at: string }>()
    for (const row of submittedRows) {
      submittedMap.set(row.homework_id, row)
    }

    const now = new Date()
    const pending: Record<string, unknown>[] = []
    const completed: Record<string, unknown>[] = []
    const expired: Record<string, unknown>[] = []

    for (const hw of allHomeworks) {
      const hwId = hw.id as number
      const submission = submittedMap.get(hwId)
      const deadline = hw.deadline as string | null
      const isExpired = deadline ? new Date(deadline) < now : false

      if (submission) {
        completed.push({
          id: hwId,
          title: hw.title,
          subject: hw.subject,
          question_count: hw.question_count,
          total_score: submission.total_score,
          max_score: submission.max_score,
          submitted_at: submission.submitted_at,
        })
      } else if (isExpired) {
        expired.push({
          id: hwId,
          title: hw.title,
          subject: hw.subject,
          question_count: hw.question_count,
          deadline: hw.deadline,
          status: 'expired',
        })
      } else {
        pending.push({
          id: hwId,
          title: hw.title,
          subject: hw.subject,
          question_count: hw.question_count,
          deadline: hw.deadline,
          status: 'published',
        })
      }
    }

    // 3. 错题本统计 —— 严格按 student_id
    const wrongAnswers = db.prepare(`
      SELECT oa.id as answer_id, oa.knowledge_point
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      WHERE os.student_id = ? AND oa.is_correct = 0
    `).all(studentId) as { answer_id: number; knowledge_point: string }[]

    const wrongbookSummary = {
      pending: 0,
      viewed: 0,
      practicing: 0,
      initial_mastery: 0,
      needs_reinforcement: 0,
    }

    if (wrongAnswers.length > 0) {
      const answerIds = wrongAnswers.map(w => w.answer_id)
      const placeholders = answerIds.map(() => '?').join(',')

      const analyses = db.prepare(`
        SELECT wqa.answer_id, wqa.viewed_at, pa.correct_count, pa.total_count, pa.id as practice_id
        FROM wrong_question_analyses wqa
        LEFT JOIN practice_attempts pa ON pa.answer_id = wqa.answer_id
        WHERE wqa.answer_id IN (${placeholders})
      `).all(...answerIds) as Record<string, unknown>[]

      const analyzedSet = new Set(analyses.map(a => a.answer_id as number))

      for (const a of analyses) {
        const viewed = a.viewed_at && (a.viewed_at as string).length > 0
        const hasPractice = a.practice_id != null
        const mastered = hasPractice && (a.correct_count as number) === (a.total_count as number)

        if (!viewed) {
          wrongbookSummary.pending++
        } else if (!hasPractice) {
          wrongbookSummary.viewed++
        } else if (mastered) {
          wrongbookSummary.initial_mastery++
        } else {
          wrongbookSummary.needs_reinforcement++
        }
      }

      // 未生成分析的错题也算 pending
      wrongbookSummary.pending += (wrongAnswers.length - analyzedSet.size)
    }

    // 4. 今日复习任务 —— follow_up_tasks 有 student_id 列，优先按 id；老库部分行 student_id 为 NULL 时回退 name+class_id 兜底
    const today = new Date().toISOString().slice(0, 10)
    const todayReviews = db.prepare(`
      SELECT id, knowledge_point, task_type, title, due_date
      FROM follow_up_tasks
      WHERE (student_id = ? OR (student_id IS NULL AND student_name = ? AND class_id = ?))
        AND due_date <= ? AND status = 'pending'
      ORDER BY
        CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
        created_at DESC
    `).all(studentId, studentName, classId, today) as Record<string, unknown>[]

    // 5. 知识点掌握度 —— 严格按 student_id
    const allAnswerRows = db.prepare(`
      SELECT oa.knowledge_point, oa.is_correct
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      WHERE os.student_id = ? AND oa.knowledge_point != ''
    `).all(studentId) as { knowledge_point: string; is_correct: number }[]

    const kpMap = new Map<string, { total: number; correct: number }>()
    for (const row of allAnswerRows) {
      const kp = row.knowledge_point
      if (!kpMap.has(kp)) {
        kpMap.set(kp, { total: 0, correct: 0 })
      }
      const entry = kpMap.get(kp)!
      entry.total++
      if (row.is_correct) entry.correct++
    }

    const knowledgeMastery = Array.from(kpMap.entries())
      .map(([kp, stats]) => {
        const rate = stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : 0
        let status = 'struggling'
        if (stats.total >= 3 && rate >= 85) status = 'mastered'
        else if (rate >= 70) status = 'initial'
        else if (rate >= 50) status = 'needs_reinforcement'

        return {
          knowledge_point: kp,
          total: stats.total,
          correct: stats.correct,
          rate,
          status,
        }
      })
      .filter(km => km.total >= 2) // 至少 2 题才显示
      .sort((a, b) => a.rate - b.rate) // 最弱的排前面

    // 6. 未完成练习数（有练习题但未提交练习的错题数）—— 严格按 student_id
    const pendingPracticeCount = db.prepare(`
      SELECT COUNT(DISTINCT pq.answer_id) as c
      FROM practice_questions pq
      JOIN objective_answers oa ON oa.id = pq.answer_id
      JOIN objective_submissions os ON os.id = oa.submission_id
      WHERE os.student_id = ? AND oa.is_correct = 0
        AND NOT EXISTS (
          SELECT 1 FROM practice_attempts pa WHERE pa.answer_id = pq.answer_id
        )
    `).get(studentId) as { c: number }

    // 汇总返回
    return NextResponse.json({
      student,
      today_tasks: {
        pending_homework_count: pending.length,
        pending_practice_count: pendingPracticeCount.c,
        pending_review_count: todayReviews.length,
      },
      homeworks: {
        pending,
        completed,
        expired,
      },
      wrongbook_summary: wrongbookSummary,
      today_reviews: todayReviews,
      knowledge_mastery: knowledgeMastery,
    })
  } catch (error: unknown) {
    return apiError(error, '学习中心数据加载失败', '加载失败')
  }
}
