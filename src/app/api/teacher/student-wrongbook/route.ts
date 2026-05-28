import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// GET: 教师查看任意（归属自己的）学生的错题本
// 鉴权：teacher session + 校验 student.owner_teacher_id 归属当前 scope
// 业务查询逻辑复用自 /api/student/wrongbook（保持单一职责，不让 student 接口同时支持教师身份）
// 入参：?student_id=（必填），knowledge_point / homework_id / mastery_status（可选筛选）
export async function GET(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const { searchParams } = new URL(req.url)
    const studentIdStr = searchParams.get('student_id')
    if (!studentIdStr) {
      return NextResponse.json({ error: '缺少 student_id' }, { status: 400 })
    }
    const studentId = parseInt(studentIdStr)
    if (isNaN(studentId)) {
      return NextResponse.json({ error: '无效的 student_id' }, { status: 400 })
    }

    // 学生归属校验：仿照 /api/students/[id] 的 404（不暴露存在性）
    const student = db.prepare(`
      SELECT id, name, owner_teacher_id FROM students WHERE id = ?
    `).get(studentId) as { id: number; name: string; owner_teacher_id: number | null } | undefined

    if (!student || !isOwnedBy(student, scope)) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }

    const knowledgePoint = searchParams.get('knowledge_point')
    const homeworkId = searchParams.get('homework_id')
    const masteryStatus = searchParams.get('mastery_status')

    const studentName = student.name

    // 查询该学生所有错题（严格按 student_id）
    let sql = `
      SELECT
        oa.id as answer_id,
        oa.student_answer,
        oa.standard_answer,
        oa.knowledge_point,
        oa.is_correct,
        oa.submission_id,
        os.student_name,
        os.submitted_at,
        os.homework_id,
        oh.title as homework_title,
        oq.id as question_id,
        oq.question_text,
        oq.question_type,
        oq.options,
        oq.explanation,
        oq.order_index
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN objective_questions oq ON oq.id = oa.question_id
      WHERE os.student_id = ?
        AND oa.is_correct = 0
    `
    const params: (string | number)[] = [studentId]

    if (knowledgePoint) {
      sql += ` AND oa.knowledge_point = ?`
      params.push(knowledgePoint)
    }
    if (homeworkId) {
      sql += ` AND os.homework_id = ?`
      params.push(parseInt(homeworkId))
    }

    sql += ` ORDER BY os.submitted_at DESC`

    const wrongAnswers = db.prepare(sql).all(...params) as Record<string, unknown>[]

    // 统计每个知识点的错题次数（用于检测"反复出错"）
    const kpWrongCounts = new Map<string, number>()
    for (const wa of wrongAnswers) {
      const kp = wa.knowledge_point as string
      if (kp) {
        kpWrongCounts.set(kp, (kpWrongCounts.get(kp) || 0) + 1)
      }
    }

    // 为每个错题附加分析和练习信息
    const enriched = wrongAnswers.map(wa => {
      const answerId = wa.answer_id as number
      const kp = wa.knowledge_point as string

      const analysis = db.prepare('SELECT * FROM wrong_question_analyses WHERE answer_id = ?').get(answerId) as Record<string, unknown> | undefined
      const practices = db.prepare('SELECT * FROM practice_questions WHERE answer_id = ? ORDER BY order_index').all(answerId) as Record<string, unknown>[]
      const attempts = db.prepare('SELECT * FROM practice_attempts WHERE answer_id = ? ORDER BY created_at DESC').all(answerId) as Record<string, unknown>[]

      // 掌握状态判定（与 /api/student/wrongbook 同口径）
      let mastery = '待处理'
      const hasViewed = analysis?.viewed_at && (analysis.viewed_at as string).length > 0

      if (practices.length > 0) {
        if (attempts.length > 0) {
          const latestAttempt = attempts[0]
          const correctCount = latestAttempt.correct_count as number
          const totalCount = latestAttempt.total_count as number
          if (correctCount === totalCount) {
            mastery = '初步掌握'
          } else {
            mastery = '仍需巩固'
          }
        } else {
          mastery = '练习中'
        }
      } else if (hasViewed) {
        mastery = '已看解析'
      }

      const kpCount = kp ? (kpWrongCounts.get(kp) || 0) : 0
      const isRepeatError = kpCount >= 3

      return {
        ...wa,
        analysis: analysis || null,
        practice_count: practices.length,
        attempt_count: attempts.length,
        latest_attempt: attempts[0] || null,
        mastery_status: mastery,
        is_repeat_error: isRepeatError,
        kp_error_count: kpCount,
      }
    })

    const filtered = masteryStatus
      ? enriched.filter(e => e.mastery_status === masteryStatus)
      : enriched

    const knowledgePoints = db.prepare(`
      SELECT DISTINCT oa.knowledge_point FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      WHERE os.student_id = ?
        AND oa.is_correct = 0 AND oa.knowledge_point != ''
      ORDER BY oa.knowledge_point
    `).all(studentId) as { knowledge_point: string }[]

    const homeworks = db.prepare(`
      SELECT DISTINCT oh.id, oh.title FROM objective_homeworks oh
      JOIN objective_submissions os ON os.homework_id = oh.id
      WHERE os.student_id = ?
      ORDER BY oh.created_at DESC
    `).all(studentId) as { id: number; title: string }[]

    return NextResponse.json({
      student_name: studentName,
      total_wrong: filtered.length,
      knowledge_points: knowledgePoints.map(kp => kp.knowledge_point),
      homeworks,
      wrong_answers: filtered,
    })
  } catch (error: unknown) {
    return apiError(error, '教师查看学生错题本错误', '获取失败')
  }
}
