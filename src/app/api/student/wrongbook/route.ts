import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { getStudentSession } from '@/lib/student-session'

// GET: 获取学生错题本
// security: 此前 student_name 来自 query，任意访问者可遍历他人错题。
// 改为强制 student_session：身份 = 当前学生，查询用 student_id（按名兜底回填前的存量数据）。
export async function GET(req: NextRequest) {
  try {
    const session = await getStudentSession(req)
    if (!session) {
      return NextResponse.json({ error: '请先登录' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const knowledgePoint = searchParams.get('knowledge_point')
    const homeworkId = searchParams.get('homework_id')
    const masteryStatus = searchParams.get('mastery_status')

    const studentId = session.student_id
    const studentName = session.student_name

    // 查询该学生所有错题。严格按 student_id 比对——旧版 OR (student_id IS NULL AND student_name = ?)
    // 兜底分支会让重名学生互相读到对方错题，已移除。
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

      // 错题分析
      const analysis = db.prepare('SELECT * FROM wrong_question_analyses WHERE answer_id = ?').get(answerId) as Record<string, unknown> | undefined

      // 练习题
      const practices = db.prepare('SELECT * FROM practice_questions WHERE answer_id = ? ORDER BY order_index').all(answerId) as Record<string, unknown>[]

      // 练习记录
      const attempts = db.prepare('SELECT * FROM practice_attempts WHERE answer_id = ? ORDER BY created_at DESC').all(answerId) as Record<string, unknown>[]

      // 掌握状态判定（增强版）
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

      // 反复出错检测：同知识点 3 次以上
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

    // 应用掌握状态筛选
    const filtered = masteryStatus
      ? enriched.filter(e => e.mastery_status === masteryStatus)
      : enriched

    // 获取该学生可用的知识点列表（用于筛选）—— 严格按 student_id
    const knowledgePoints = db.prepare(`
      SELECT DISTINCT oa.knowledge_point FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      WHERE os.student_id = ?
        AND oa.is_correct = 0 AND oa.knowledge_point != ''
      ORDER BY oa.knowledge_point
    `).all(studentId) as { knowledge_point: string }[]

    // 获取该学生提交过的作业列表（用于筛选）—— 严格按 student_id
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
    return apiError(error, '获取错题本错误', '获取失败')
  }
}
