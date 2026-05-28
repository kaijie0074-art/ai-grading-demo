import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { resolveParentStudent } from '@/lib/parent-auth'

// GET: 家长端学习档案聚合数据
// 鉴权（Wave2-A2）：优先 ?token= 家长会话；兜底 class_id/student_name/view_code。
// 一律以 session/查看码"反查到的" student_id 为准，忽略客户端传的身份字段，防止跨绑定 IDOR。
export async function GET(req: NextRequest) {
  try {
    const auth = resolveParentStudent(req)
    if (!auth.ok) {
      return NextResponse.json(
        { error: auth.error },
        auth.retryAfterSec
          ? { status: auth.status, headers: { 'Retry-After': String(auth.retryAfterSec) } }
          : { status: auth.status },
      )
    }
    const { id: studentId, name: sName, class_id: sClassId, class_name: sClassName } = auth.student

    // 2. 30天概览数据
    // 安全：一律用 trusted student_id 过滤（不再用 student_name + class_id 组合），
    // 防跨班同名学生 IDOR。孤儿数据（student_id IS NULL）对家长端不可见。
    const submissions30d = db.prepare(`
      SELECT s.id, s.total_score, s.max_score, s.submitted_at
      FROM objective_submissions s
      WHERE s.student_id = ?
        AND s.submitted_at >= datetime('now', '-30 days', 'localtime')
      ORDER BY s.submitted_at DESC
    `).all(studentId) as Record<string, unknown>[]

    const hwCount = submissions30d.length
    const subIds30d = submissions30d.map(s => s.id as number)

    let totalQuestions30d = 0
    let totalCorrect30d = 0
    let totalWrong30d = 0

    if (subIds30d.length > 0) {
      const placeholders = subIds30d.map(() => '?').join(',')
      const answerStats = db.prepare(`
        SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
        FROM objective_answers WHERE submission_id IN (${placeholders})
      `).get(...subIds30d) as { total: number; correct: number }
      totalQuestions30d = answerStats.total || 0
      totalCorrect30d = answerStats.correct || 0
      totalWrong30d = totalQuestions30d - totalCorrect30d
    }

    const avgAccuracy = totalQuestions30d > 0 ? Math.round((totalCorrect30d / totalQuestions30d) * 100) : 0

    // 30天内的练习和复习统计
    let practiceCount30d = 0
    let reviewCount30d = 0
    if (subIds30d.length > 0) {
      const placeholders = subIds30d.map(() => '?').join(',')
      const wrongAnswerIds = db.prepare(`
        SELECT a.id FROM objective_answers a
        WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
      `).all(...subIds30d) as { id: number }[]

      if (wrongAnswerIds.length > 0) {
        const waPlaceholders = wrongAnswerIds.map(() => '?').join(',')
        const waIds = wrongAnswerIds.map(w => w.id)
        const practiceRows = db.prepare(`
          SELECT COUNT(*) as c FROM practice_attempts
          WHERE answer_id IN (${waPlaceholders})
            AND created_at >= datetime('now', '-30 days', 'localtime')
        `).get(...waIds) as { c: number }
        practiceCount30d = practiceRows.c

        const reviewRows = db.prepare(`
          SELECT COUNT(*) as c FROM follow_up_tasks
          WHERE student_id = ? AND status = 'done'
            AND completed_at >= datetime('now', '-30 days', 'localtime')
        `).get(studentId) as { c: number }
        reviewCount30d = reviewRows.c
      }
    }

    // 3. 错题总数和掌握状态
    const allWrongAnswers = db.prepare(`
      SELECT oa.id as answer_id
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      WHERE os.student_id = ? AND oa.is_correct = 0
    `).all(studentId) as { answer_id: number }[]

    const totalWrong = allWrongAnswers.length
    let masteredWrong = 0
    let needsReinforcementWrong = 0

    if (allWrongAnswers.length > 0) {
      const waIds = allWrongAnswers.map(w => w.answer_id)
      const waPlaceholders = waIds.map(() => '?').join(',')

      const analyses = db.prepare(`
        SELECT wqa.answer_id, wqa.viewed_at, pa.correct_count, pa.total_count, pa.id as practice_id
        FROM wrong_question_analyses wqa
        LEFT JOIN practice_attempts pa ON pa.answer_id = wqa.answer_id
        WHERE wqa.answer_id IN (${waPlaceholders})
      `).all(...waIds) as Record<string, unknown>[]

      for (const a of analyses) {
        const viewed = a.viewed_at && (a.viewed_at as string).length > 0
        const hasPractice = a.practice_id != null
        const mastered = hasPractice && (a.correct_count as number) === (a.total_count as number)

        if (mastered) {
          masteredWrong++
        } else if (viewed || hasPractice) {
          needsReinforcementWrong++
        }
      }
    }

    // 4. 薄弱知识点 Top 5
    let weakPoints: { knowledge_point: string; error_count: number; mastery_status: string; suggested_action: string }[] = []
    if (subIds30d.length > 0) {
      const placeholders = subIds30d.map(() => '?').join(',')
      const weakRows = db.prepare(`
        SELECT a.knowledge_point,
          COUNT(*) as total_count,
          SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) as wrong_count
        FROM objective_answers a
        WHERE a.submission_id IN (${placeholders}) AND a.knowledge_point != ''
        GROUP BY a.knowledge_point
        HAVING wrong_count > 0
        ORDER BY wrong_count DESC
        LIMIT 5
      `).all(...subIds30d) as { knowledge_point: string; total_count: number; wrong_count: number }[]

      weakPoints = weakRows.map(row => {
        const accuracy = Math.round(((row.total_count - row.wrong_count) / row.total_count) * 100)
        let masteryStatus = 'struggling'
        let suggestedAction = '需要重点复习'

        if (accuracy >= 70) {
          masteryStatus = 'initial'
          suggestedAction = '继续巩固练习'
        } else if (accuracy >= 50) {
          masteryStatus = 'needs_reinforcement'
          suggestedAction = '建议专项练习'
        }

        return {
          knowledge_point: row.knowledge_point,
          error_count: row.wrong_count,
          mastery_status: masteryStatus,
          suggested_action: suggestedAction,
        }
      })
    }

    // 5. 错题补救统计
    let viewedAnalysis = 0
    let completedPractice = 0
    let initialMastery = 0
    if (allWrongAnswers.length > 0) {
      const waIds = allWrongAnswers.map(w => w.answer_id)
      const waPlaceholders = waIds.map(() => '?').join(',')

      const analyses = db.prepare(`
        SELECT wqa.answer_id, wqa.viewed_at, pa.correct_count, pa.total_count, pa.id as practice_id
        FROM wrong_question_analyses wqa
        LEFT JOIN practice_attempts pa ON pa.answer_id = wqa.answer_id
        WHERE wqa.answer_id IN (${waPlaceholders})
      `).all(...waIds) as Record<string, unknown>[]

      for (const a of analyses) {
        const viewed = a.viewed_at && (a.viewed_at as string).length > 0
        const hasPractice = a.practice_id != null
        const mastered = hasPractice && (a.correct_count as number) === (a.total_count as number)

        if (viewed) viewedAnalysis++
        if (hasPractice) completedPractice++
        if (mastered) initialMastery++
      }
    }

    const errorRemediation = {
      total_wrong: totalWrong,
      viewed_analysis: viewedAnalysis,
      completed_practice: completedPractice,
      completed_review: reviewCount30d,
      initial_mastery: initialMastery,
      needs_reinforcement: needsReinforcementWrong,
    }

    // 6. 学习状态判断
    let learningStatus = 'insufficient_data'
    if (subIds30d.length >= 2) {
      const accuracyTrend = submissions30d.map(sub => {
        const answers = db.prepare(`
          SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
          FROM objective_answers WHERE submission_id = ?
        `).get(sub.id as number) as { total: number; correct: number }
        return answers.total > 0 ? Math.round((answers.correct / answers.total) * 100) : 0
      }).reverse()

      if (accuracyTrend.length >= 3) {
        const recentRates = accuracyTrend.slice(-5)
        const avg = recentRates.reduce((s, r) => s + r, 0) / recentRates.length
        const maxRate = Math.max(...recentRates)
        const minRate = Math.min(...recentRates)
        const spread = maxRate - minRate

        if (avg >= 85 && needsReinforcementWrong < 3) {
          learningStatus = 'stable'
        } else if (spread > 30) {
          learningStatus = 'normal'
        } else if (avg >= 65) {
          learningStatus = 'normal'
        } else {
          learningStatus = 'needs_reinforcement'
        }
      } else {
        const avg = accuracyTrend.reduce((s, r) => s + r, 0) / accuracyTrend.length
        if (avg >= 85) learningStatus = 'stable'
        else if (avg >= 65) learningStatus = 'normal'
        else learningStatus = 'needs_reinforcement'
      }
    }

    // 7. 报告列表
    // 安全：按 trusted student_id 过滤；NULL student_id 的孤儿报告不返回。
    const reports = db.prepare(`
      SELECT id, period, report_type, created_at, share_token
      FROM parent_reports
      WHERE student_id = ?
      ORDER BY created_at DESC
    `).all(studentId) as { id: number; period: string; report_type: string; created_at: string; share_token: string }[]

    const reportList = reports.map(r => ({
      id: r.id,
      title: r.period,
      report_type: r.report_type,
      created_at: r.created_at,
      share_token: r.share_token,
    }))

    // 8. 教师建议
    const aiProfile = db.prepare(`
      SELECT parent_summary, teacher_suggestion, generated_at
      FROM student_ai_profiles
      WHERE student_id = ?
      ORDER BY generated_at DESC
      LIMIT 1
    `).get(studentId) as Record<string, unknown> | undefined

    const teacherSuggestion = aiProfile?.parent_summary as string || ''

    // 最近更新时间
    const lastUpdate = submissions30d.length > 0
      ? (submissions30d[0].submitted_at as string)
      : ''

    return NextResponse.json({
      student: {
        name: sName,
        class_name: sClassName,
        class_id: sClassId,
      },
      learning_status: learningStatus,
      last_update: lastUpdate,
      overview_30d: {
        homework_count: hwCount,
        avg_accuracy: avgAccuracy,
        wrong_count: totalWrong30d,
        practice_count: practiceCount30d,
        review_count: reviewCount30d,
        mastered_wrong: masteredWrong,
        needs_reinforcement: needsReinforcementWrong,
      },
      weak_points: weakPoints,
      error_remediation: errorRemediation,
      reports: reportList,
      teacher_suggestion: teacherSuggestion,
    })
  } catch (error: unknown) {
    return apiError(error, '学习档案数据加载失败', '加载失败')
  }
}
