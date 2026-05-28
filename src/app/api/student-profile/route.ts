import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// GET: 聚合学生学习画像数据
export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const studentId = req.nextUrl.searchParams.get('studentId')
  const classId = req.nextUrl.searchParams.get('classId')
  const studentName = req.nextUrl.searchParams.get('studentName')
  const range = req.nextUrl.searchParams.get('range') || 'all'

  // 计算时间范围
  let dateFilter = ''
  if (range === '7d') {
    dateFilter = "AND s.submitted_at >= datetime('now', '-7 days', 'localtime')"
  } else if (range === '30d') {
    dateFilter = "AND s.submitted_at >= datetime('now', '-30 days', 'localtime')"
  }

  // 查找学生
  let student: Record<string, unknown> | undefined
  if (studentId) {
    student = db.prepare(`
      SELECT s.id, s.name, s.class_id, s.parent_view_code, s.owner_teacher_id, c.name AS class_name
      FROM students s
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE s.id = ?
    `).get(Number(studentId)) as Record<string, unknown> | undefined
  } else if (classId && studentName) {
    student = db.prepare(`
      SELECT s.id, s.name, s.class_id, s.parent_view_code, s.owner_teacher_id, c.name AS class_name
      FROM students s
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE s.class_id = ? AND s.name = ?
    `).get(Number(classId), studentName) as Record<string, unknown> | undefined
  }

  if (!student || !isOwnedBy(student as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '未找到该学生' }, { status: 404 })
  }

  const sName = student.name as string
  const sClassId = student.class_id as number

  // 1. 总览统计
  const submissions = db.prepare(`
    SELECT s.id, s.total_score, s.max_score, s.submitted_at
    FROM objective_submissions s
    LEFT JOIN objective_homeworks h ON h.id = s.homework_id
    WHERE s.student_name = ? ${sClassId ? 'AND h.class_id = ?' : ''} ${dateFilter}
    ORDER BY s.submitted_at DESC
  `).all(...(sClassId ? [sName, sClassId] : [sName])) as Record<string, unknown>[]

  const totalHomeworks = submissions.length

  // 正确率趋势
  const accuracyTrend = submissions.map(sub => {
    const answers = db.prepare(`
      SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
      FROM objective_answers WHERE submission_id = ?
    `).get(sub.id as number) as Record<string, number>
    const rate = answers.total > 0 ? Math.round((answers.correct / answers.total) * 100) : 0
    return {
      date: (sub.submitted_at as string).slice(0, 10),
      rate,
      homework_id: sub.id,
    }
  }).reverse()

  // 总答题数和总错题数
  const allSubmissionIds = submissions.map(s => s.id as number)
  let totalQuestions = 0
  let totalWrong = 0
  let totalCorrect = 0

  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const answerStats = db.prepare(`
      SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
      FROM objective_answers WHERE submission_id IN (${placeholders})
    `).get(...allSubmissionIds) as Record<string, number>
    totalQuestions = answerStats.total || 0
    totalCorrect = answerStats.correct || 0
    totalWrong = totalQuestions - totalCorrect
  }

  const avgAccuracy = totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0

  // 2. 薄弱知识点
  let weakPoints: { knowledge_point: string; wrong_count: number; total_count: number; accuracy: number }[] = []
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const weakRows = db.prepare(`
      SELECT a.knowledge_point,
        COUNT(*) as total_count,
        SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) as wrong_count
      FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.knowledge_point != ''
      GROUP BY a.knowledge_point
      HAVING wrong_count > 0
      ORDER BY wrong_count DESC
      LIMIT 10
    `).all(...allSubmissionIds) as Record<string, unknown>[]

    weakPoints = weakRows.map(row => ({
      knowledge_point: row.knowledge_point as string,
      wrong_count: row.wrong_count as number,
      total_count: row.total_count as number,
      accuracy: Math.round((((row.total_count as number) - (row.wrong_count as number)) / (row.total_count as number)) * 100),
    }))
  }

  // 3. 错题列表（含错因标签）
  let wrongQuestions: Record<string, unknown>[] = []
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    wrongQuestions = db.prepare(`
      SELECT a.id AS answer_id, a.student_answer, a.standard_answer, a.is_correct, a.knowledge_point,
        q.question_text, q.question_type, q.options, q.explanation,
        h.title AS homework_title, s.submitted_at,
        wqa.primary_error_reason, wqa.secondary_error_reason, wqa.error_reason_explanation,
        wqa.error_reason_confidence, wqa.error_reason_source, wqa.teacher_confirmed_error_reason
      FROM objective_answers a
      JOIN objective_questions q ON q.id = a.question_id
      JOIN objective_submissions s ON s.id = a.submission_id
      LEFT JOIN objective_homeworks h ON h.id = s.homework_id
      LEFT JOIN wrong_question_analyses wqa ON wqa.answer_id = a.id
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
      ORDER BY s.submitted_at DESC
      LIMIT 20
    `).all(...allSubmissionIds) as Record<string, unknown>[]
  }

  // 4. 练习统计
  let practiceStats = { total: 0, completed: 0, avgCorrectRate: 0 }
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const wrongAnswerIds = db.prepare(`
      SELECT a.id FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
    `).all(...allSubmissionIds) as { id: number }[]

    if (wrongAnswerIds.length > 0) {
      const waPlaceholders = wrongAnswerIds.map(() => '?').join(',')
      const waIds = wrongAnswerIds.map(w => w.id)

      const practiceQCount = db.prepare(`
        SELECT COUNT(*) as c FROM practice_questions WHERE answer_id IN (${waPlaceholders})
      `).get(...waIds) as { c: number }

      const practiceAttempts = db.prepare(`
        SELECT correct_count, total_count FROM practice_attempts WHERE answer_id IN (${waPlaceholders})
      `).all(...waIds) as { correct_count: number; total_count: number }[]

      const totalAttempted = practiceAttempts.reduce((s, a) => s + a.total_count, 0)
      const totalCorrectPractice = practiceAttempts.reduce((s, a) => s + a.correct_count, 0)

      practiceStats = {
        total: practiceQCount.c,
        completed: practiceAttempts.length,
        avgCorrectRate: totalAttempted > 0 ? Math.round((totalCorrectPractice / totalAttempted) * 100) : 0,
      }
    }
  }

  // 5. 复习包统计
  let reviewStats = { total: 0, completed: 0 }
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const wrongAnswerIds = db.prepare(`
      SELECT a.id FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
    `).all(...allSubmissionIds) as { id: number }[]

    if (wrongAnswerIds.length > 0) {
      const waPlaceholders = wrongAnswerIds.map(() => '?').join(',')
      const waIds = wrongAnswerIds.map(w => w.id)
      const rpStats = db.prepare(`
        SELECT COUNT(*) as total
        FROM objective_review_packages WHERE answer_id IN (${waPlaceholders})
      `).get(...waIds) as { total: number }
      reviewStats = { total: rpStats.total || 0, completed: rpStats.total || 0 }
    }
  }

  // 6. 学习状态判断（增强版）
  let learningStatus = 'insufficient'
  let statusLabel = '数据不足'

  // 计算近30天提交数（用于数据不足判断）
  const recent30dSubmissions = db.prepare(`
    SELECT COUNT(*) as c FROM objective_submissions s
    LEFT JOIN objective_homeworks h ON h.id = s.homework_id
    WHERE s.student_name = ? ${sClassId ? 'AND h.class_id = ?' : ''}
    AND s.submitted_at >= datetime('now', '-30 days', 'localtime')
  `).get(...(sClassId ? [sName, sClassId] : [sName])) as { c: number }

  // 计算待处理错题数
  let pendingWrongCount = 0
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const wrongAnswerIds = db.prepare(`
      SELECT a.id FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
    `).all(...allSubmissionIds) as { id: number }[]

    if (wrongAnswerIds.length > 0) {
      const waPlaceholders = wrongAnswerIds.map(() => '?').join(',')
      const waIds = wrongAnswerIds.map(w => w.id)
      pendingWrongCount = (db.prepare(`
        SELECT COUNT(*) as c FROM wrong_question_analyses
        WHERE answer_id IN (${waPlaceholders}) AND (viewed_at = '' OR viewed_at IS NULL)
      `).get(...waIds) as { c: number }).c
    }
  }

  if (recent30dSubmissions.c < 2) {
    learningStatus = 'insufficient'
    statusLabel = '数据不足'
  } else if (accuracyTrend.length >= 3) {
    const recentRates = accuracyTrend.slice(-5).map(t => t.rate)
    const avg = recentRates.reduce((s, r) => s + r, 0) / recentRates.length
    const maxRate = Math.max(...recentRates)
    const minRate = Math.min(...recentRates)
    const spread = maxRate - minRate

    if (avg >= 85 && pendingWrongCount < 3) {
      learningStatus = 'stable'
      statusLabel = '稳定提升'
    } else if (spread > 30) {
      learningStatus = 'fluctuating'
      statusLabel = '近期学习波动'
    } else if (avg >= 65) {
      learningStatus = 'normal'
      statusLabel = '正常学习中'
    } else {
      learningStatus = 'needs_reinforcement'
      statusLabel = '需要重点巩固'
    }
  } else if (accuracyTrend.length >= 1) {
    const avg = accuracyTrend.reduce((s, t) => s + t.rate, 0) / accuracyTrend.length
    if (avg >= 85) {
      learningStatus = 'stable'
      statusLabel = '稳定提升'
    } else if (avg >= 65) {
      learningStatus = 'normal'
      statusLabel = '正常学习中'
    } else {
      learningStatus = 'needs_reinforcement'
      statusLabel = '需要重点巩固'
    }
  }

  // 7. 优势模块
  let strengths: string[] = []
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    // 知识点正确率 > 85% 且 >= 3 次尝试
    const strongPoints = db.prepare(`
      SELECT a.knowledge_point,
        COUNT(*) as total_count,
        SUM(CASE WHEN a.is_correct = 1 THEN 1 ELSE 0 END) as correct_count
      FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.knowledge_point != ''
      GROUP BY a.knowledge_point
      HAVING total_count >= 3 AND (correct_count * 1.0 / total_count) >= 0.85
      ORDER BY (correct_count * 1.0 / total_count) DESC
      LIMIT 3
    `).all(...allSubmissionIds) as { knowledge_point: string; total_count: number; correct_count: number }[]

    for (const sp of strongPoints) {
      const acc = Math.round((sp.correct_count / sp.total_count) * 100)
      strengths.push(`${sp.knowledge_point}（正确率 ${acc}%）`)
    }

    // 练习完成率高
    if (practiceStats.total > 0 && practiceStats.completed >= practiceStats.total * 0.8) {
      strengths.push('练习完成率高，学习主动性好')
    }

    // 提交节奏稳定
    if (submissions.length >= 4) {
      const dates = submissions.map(s => (s.submitted_at as string).slice(0, 10))
      const uniqueDates = Array.from(new Set(dates))
      if (uniqueDates.length >= 3) {
        strengths.push('提交节奏稳定，学习规律性好')
      }
    }

    strengths = strengths.slice(0, 3)
  }

  if (strengths.length === 0 && allSubmissionIds.length > 0) {
    strengths.push('数据较少，暂不生成优势判断')
  }

  // 8. 增强薄弱知识点（带优先级）
  let enhancedWeakPoints: { knowledge_point: string; wrong_count: number; total_count: number; accuracy: number; priority: string }[] = []
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    // 获取所有错题的知识点和最近错误时间
    const weakRows = db.prepare(`
      SELECT a.knowledge_point,
        COUNT(*) as total_count,
        SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) as wrong_count,
        MAX(s.submitted_at) as last_wrong_at
      FROM objective_answers a
      JOIN objective_submissions s ON s.id = a.submission_id
      WHERE a.submission_id IN (${placeholders}) AND a.knowledge_point != ''
      GROUP BY a.knowledge_point
      HAVING wrong_count > 0
      ORDER BY wrong_count DESC
    `).all(...allSubmissionIds) as Record<string, unknown>[]

    enhancedWeakPoints = weakRows.slice(0, 5).map(row => {
      const wrongCount = row.wrong_count as number
      const totalCount = row.total_count as number
      const accuracy = Math.round(((totalCount - wrongCount) / totalCount) * 100)

      // 优先级判断：仍需巩固 > 最近错误 > 错误次数多
      let priority = 'low'
      if (accuracy < 50 || wrongCount >= 5) {
        priority = 'high'
      } else if (accuracy < 70 || wrongCount >= 3) {
        priority = 'medium'
      }

      return {
        knowledge_point: row.knowledge_point as string,
        wrong_count: wrongCount,
        total_count: totalCount,
        accuracy,
        priority,
      }
    })

    // 按优先级排序：high > medium > low
    const priorityOrder: Record<string, number> = { high: 0, medium: 1, low: 2 }
    enhancedWeakPoints.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority])
  }

  // 9. 反复出错模块
  let recurringErrors: { knowledge_point: string; error_count: number; detail: string }[] = []
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    // 知识点错误 >= 3 次
    const recurring = db.prepare(`
      SELECT a.knowledge_point,
        COUNT(*) as error_count
      FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0 AND a.knowledge_point != ''
      GROUP BY a.knowledge_point
      HAVING error_count >= 3
      ORDER BY error_count DESC
      LIMIT 5
    `).all(...allSubmissionIds) as { knowledge_point: string; error_count: number }[]

    recurringErrors = recurring.map(r => ({
      knowledge_point: r.knowledge_point,
      error_count: r.error_count,
      detail: `该知识点已错 ${r.error_count} 次，需要重点巩固`,
    }))

    // 也检查最近3次提交中有2次以上错误的知识点
    if (accuracyTrend.length >= 3) {
      const recentSubmissionIds = submissions.slice(0, 3).map(s => s.id as number)
      const recentPlaceholders = recentSubmissionIds.map(() => '?').join(',')
      const recentRecurring = db.prepare(`
        SELECT a.knowledge_point,
          COUNT(*) as error_count
        FROM objective_answers a
        WHERE a.submission_id IN (${recentPlaceholders}) AND a.is_correct = 0 AND a.knowledge_point != ''
        GROUP BY a.knowledge_point
        HAVING error_count >= 2
        ORDER BY error_count DESC
      `).all(...recentSubmissionIds) as { knowledge_point: string; error_count: number }[]

      for (const rr of recentRecurring) {
        if (!recurringErrors.find(r => r.knowledge_point === rr.knowledge_point)) {
          recurringErrors.push({
            knowledge_point: rr.knowledge_point,
            error_count: rr.error_count,
            detail: `最近 3 次作业中错 ${rr.error_count} 次，需关注`,
          })
        }
      }
    }
  }

  // 10. 高频错因统计
  let topErrorReasons: { reason: string; count: number }[] = []
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const wrongAnswerIds = db.prepare(`
      SELECT a.id FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
    `).all(...allSubmissionIds) as { id: number }[]

    if (wrongAnswerIds.length > 0) {
      const waPlaceholders = wrongAnswerIds.map(() => '?').join(',')
      const waIds = wrongAnswerIds.map(w => w.id)
      const errorReasonRows = db.prepare(`
        SELECT primary_error_reason as reason, COUNT(*) as count
        FROM wrong_question_analyses
        WHERE answer_id IN (${waPlaceholders}) AND primary_error_reason != ''
        GROUP BY primary_error_reason
        ORDER BY count DESC
        LIMIT 5
      `).all(...waIds) as { reason: string; count: number }[]
      topErrorReasons = errorReasonRows
    }
  }

  // 11. 错题掌握状态统计
  let masteryStatusStats = { pending: 0, viewed: 0, practicing: 0, mastered: 0, needsReinforcement: 0, recurring: 0 }
  if (allSubmissionIds.length > 0) {
    const placeholders = allSubmissionIds.map(() => '?').join(',')
    const wrongAnswerIds = db.prepare(`
      SELECT a.id FROM objective_answers a
      WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
    `).all(...allSubmissionIds) as { id: number }[]

    if (wrongAnswerIds.length > 0) {
      const waPlaceholders = wrongAnswerIds.map(() => '?').join(',')
      const waIds = wrongAnswerIds.map(w => w.id)

      // 通过 wrong_question_analyses 的 viewed_at 判断状态
      const analyses = db.prepare(`
        SELECT wqa.*, pa.id as practice_id, pa.correct_count, pa.total_count
        FROM wrong_question_analyses wqa
        LEFT JOIN practice_attempts pa ON pa.answer_id = wqa.answer_id
        WHERE wqa.answer_id IN (${waPlaceholders})
      `).all(...waIds) as Record<string, unknown>[]

      for (const a of analyses) {
        const viewed = a.viewed_at && a.viewed_at !== ''
        const hasPractice = a.practice_id != null
        const mastered = hasPractice && (a.correct_count as number) === (a.total_count as number)

        if (!viewed) {
          masteryStatusStats.pending++
        } else if (!hasPractice) {
          masteryStatusStats.viewed++
        } else if (mastered) {
          masteryStatusStats.mastered++
        } else {
          masteryStatusStats.practicing++
        }
      }

      // 未生成分析的错题也算 pending
      const analyzedCount = analyses.length
      masteryStatusStats.pending += (wrongAnswerIds.length - analyzedCount)
    }
  }

  // 11. 下一阶段学习路径
  let nextStagePath: string[] = []
  if (enhancedWeakPoints.length > 0) {
    const highPriority = enhancedWeakPoints.filter(wp => wp.priority === 'high')
    const mediumPriority = enhancedWeakPoints.filter(wp => wp.priority === 'medium')

    if (highPriority.length > 0) {
      nextStagePath.push(`优先巩固「${highPriority[0].knowledge_point}」，这是当前最薄弱的知识点`)
    }
    if (mediumPriority.length > 0) {
      nextStagePath.push(`加强「${mediumPriority[0].knowledge_point}」的练习`)
    }
    if (practiceStats.total > 0 && practiceStats.completed < practiceStats.total) {
      nextStagePath.push(`完成剩余 ${practiceStats.total - practiceStats.completed} 道练习题`)
    }
    if (recurringErrors.length > 0) {
      nextStagePath.push(`针对反复出错的知识点进行专项复习`)
    }
    nextStagePath = nextStagePath.slice(0, 3)
  }

  if (nextStagePath.length === 0) {
    nextStagePath.push('继续保持当前的学习节奏')
  }

  return NextResponse.json({
    student: {
      id: student.id,
      name: student.name,
      class_name: student.class_name,
      class_id: student.class_id,
    },
    overview: {
      totalHomeworks,
      avgAccuracy,
      totalQuestions,
      totalWrong,
      totalCorrect,
      practiceCompletion: practiceStats.total > 0 ? Math.round((practiceStats.completed / practiceStats.total) * 100) : 0,
      reviewCompletion: reviewStats.total > 0 ? Math.round((reviewStats.completed / reviewStats.total) * 100) : 0,
    },
    accuracyTrend,
    weakPoints,
    enhancedWeakPoints,
    wrongQuestions,
    practiceStats,
    reviewStats,
    learningStatus: {
      status: learningStatus,
      label: statusLabel,
    },
    strengths,
    recurringErrors,
    topErrorReasons,
    masteryStatusStats,
    nextStagePath,
  })
}
