import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 老师工作台数据聚合
export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const range = req.nextUrl.searchParams.get('range') || '7d'

  let dateFilter = ''
  if (range === '7d') {
    dateFilter = "AND submitted_at >= datetime('now', '-7 days', 'localtime')"
  } else if (range === '30d') {
    dateFilter = "AND submitted_at >= datetime('now', '-30 days', 'localtime')"
  }

  // 给所有源 SELECT 加 owner 过滤：
  //   - objective_homeworks 有 owner_teacher_id，通过它过滤 submissions/answers
  //   - parent_reports 有 owner_teacher_id，直接过滤
  //   - classes 有 owner_teacher_id，通过它过滤 students
  const ownerHwCond = scope.isAdmin ? '' : ' AND oh.owner_teacher_id = ?'
  const ownerHwParam: unknown[] = scope.isAdmin ? [] : [scope.teacherId]
  const ownerPrCond = scope.isAdmin ? '' : ' AND owner_teacher_id = ?'
  const ownerPrParam: unknown[] = scope.isAdmin ? [] : [scope.teacherId]
  const ownerClassCond = scope.isAdmin ? '' : ' AND c.owner_teacher_id = ?'
  const ownerClassParam: unknown[] = scope.isAdmin ? [] : [scope.teacherId]

  try {
    // 1. 今日概览
    // 待批改作业数（已关闭但未查看结果的作业）
    const pendingHomeworkReviews = (db.prepare(`
      SELECT COUNT(DISTINCT oh.id) as c
      FROM objective_homeworks oh
      JOIN objective_submissions os ON os.homework_id = oh.id
      WHERE oh.status = 'closed'${ownerHwCond}
      AND oh.id NOT IN (
        SELECT DISTINCT homework_id FROM parent_reports WHERE homework_id IS NOT NULL
      )
    `).get(...ownerHwParam) as { c: number }).c

    // 待审核家长周报数
    const pendingReportReviews = (db.prepare(`
      SELECT COUNT(*) as c FROM parent_reports
      WHERE status IN ('draft', 'pending_review')${ownerPrCond}
    `).get(...ownerPrParam) as { c: number }).c

    // Feature ③: 家长留言但教师未回复的条数
    const pendingFeedbackCount = (db.prepare(`
      SELECT COUNT(*) as c FROM parent_reports
      WHERE parent_feedback IS NOT NULL AND teacher_reply IS NULL${ownerPrCond}
    `).get(...ownerPrParam) as { c: number }).c

    // 需要关注的学生数（正确率 < 60% 或有反复出错知识点）
    const studentsNeedingAttention = db.prepare(`
      SELECT COUNT(DISTINCT os.student_name) as c
      FROM objective_submissions os
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      WHERE os.submitted_at >= datetime('now', '-30 days', 'localtime')${ownerHwCond}
      GROUP BY os.student_name
      HAVING ROUND(100.0 * SUM(CASE WHEN (SELECT is_correct FROM objective_answers oa WHERE oa.submission_id = os.id LIMIT 1) = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(os.id), 0), 1) < 60
    `).all(...ownerHwParam) as { c: number }[]
    const attentionCount = studentsNeedingAttention.length

    // 最近7天作业提交率
    const recentHomeworks = db.prepare(`
      SELECT oh.id, oh.title, oh.class_id,
        (SELECT COUNT(*) FROM students s WHERE s.class_id = oh.class_id) as student_count
      FROM objective_homeworks oh
      WHERE oh.status = 'published'${ownerHwCond}
      AND oh.created_at >= datetime('now', '-7 days', 'localtime')
    `).all(...ownerHwParam) as { id: number; title: string; class_id: number; student_count: number }[]

    let totalExpected = 0
    let totalSubmitted = 0
    for (const hw of recentHomeworks) {
      totalExpected += hw.student_count || 0
      const submitted = (db.prepare(`
        SELECT COUNT(*) as c FROM objective_submissions WHERE homework_id = ?
      `).get(hw.id) as { c: number }).c
      totalSubmitted += submitted
    }
    const submissionRate = totalExpected > 0 ? Math.round((totalSubmitted / totalExpected) * 100) : 0

    // 2. 行动事项
    // 已关闭但未审核的作业
    const unreviewedHomeworks = db.prepare(`
      SELECT oh.id, oh.title, c.name as class_name,
        (SELECT COUNT(*) FROM objective_submissions os WHERE os.homework_id = oh.id) as submission_count
      FROM objective_homeworks oh
      JOIN classes c ON c.id = oh.class_id
      WHERE oh.status = 'closed'${ownerHwCond}
      ORDER BY oh.created_at DESC
      LIMIT 5
    `).all(...ownerHwParam) as { id: number; title: string; class_name: string; submission_count: number }[]

    // 草稿/待审核周报
    const pendingReports = db.prepare(`
      SELECT pr.id, pr.student_name, pr.status, pr.created_at, pr.report_type,
        c.name as class_name
      FROM parent_reports pr
      LEFT JOIN students s ON s.name = pr.student_name
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE pr.status IN ('draft', 'pending_review')${scope.isAdmin ? '' : ' AND pr.owner_teacher_id = ?'}
      ORDER BY pr.created_at DESC
      LIMIT 5
    `).all(...(scope.isAdmin ? [] : [scope.teacherId])) as { id: number; student_name: string; status: string; created_at: string; report_type: string; class_name: string }[]

    // 3. 需要讨论的作业（错误率 >= 40% 的题目）
    const homeworksToDiscuss = db.prepare(`
      SELECT
        oh.id, oh.title, c.name as class_name,
        COUNT(DISTINCT os.id) as submission_count,
        ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as accuracy,
        COUNT(DISTINCT CASE WHEN (
          SELECT COUNT(*) FROM objective_answers oa2
          WHERE oa2.question_id = oa.question_id AND oa2.is_correct = 0
          AND oa2.submission_id IN (SELECT id FROM objective_submissions WHERE homework_id = oh.id)
        ) * 100.0 / NULLIF((SELECT COUNT(*) FROM objective_submissions WHERE homework_id = oh.id), 0) >= 40
        THEN oa.question_id END) as high_error_question_count
      FROM objective_homeworks oh
      JOIN classes c ON c.id = oh.class_id
      JOIN objective_submissions os ON os.homework_id = oh.id
      JOIN objective_answers oa ON oa.submission_id = os.id
      WHERE oh.status = 'published'${ownerHwCond}
      GROUP BY oh.id
      HAVING high_error_question_count > 0
      ORDER BY accuracy ASC
      LIMIT 5
    `).all(...ownerHwParam) as { id: number; title: string; class_name: string; submission_count: number; accuracy: number; high_error_question_count: number }[]

    // 4. 需要关注的学生
    const studentsAttention = db.prepare(`
      SELECT
        os.student_name,
        c.name as class_name,
        c.id as class_id,
        ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as accuracy,
        COUNT(DISTINCT os.id) as submission_count
      FROM objective_submissions os
      JOIN objective_answers oa ON oa.submission_id = os.id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE os.submitted_at >= datetime('now', '-30 days', 'localtime')${ownerHwCond}
      GROUP BY os.student_name, c.id
      HAVING accuracy < 60
      ORDER BY accuracy ASC
      LIMIT 10
    `).all(...ownerHwParam) as { student_name: string; class_name: string; class_id: number; accuracy: number; submission_count: number }[]

    // 为每个需要关注的学生确定原因
    const studentsWithReasons = studentsAttention.map(stu => {
      const reasons: string[] = []

      if (stu.accuracy < 60) {
        reasons.push('正确率偏低')
      }

      // 检查是否有反复出错的知识点
      const recurringKP = db.prepare(`
        SELECT oa.knowledge_point, COUNT(*) as error_count
        FROM objective_answers oa
        JOIN objective_submissions os ON os.id = oa.submission_id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE os.student_name = ? AND oh.class_id = ? AND oa.is_correct = 0 AND oa.knowledge_point != ''
        GROUP BY oa.knowledge_point
        HAVING error_count >= 3
        LIMIT 1
      `).get(stu.student_name, stu.class_id) as { knowledge_point: string; error_count: number } | undefined

      if (recurringKP) {
        reasons.push(`反复出错: ${recurringKP.knowledge_point}`)
      }

      // 检查未完成的复习任务
      const incompleteReviews = (db.prepare(`
        SELECT COUNT(*) as c
        FROM objective_review_packages orp
        JOIN objective_answers oa ON oa.id = orp.answer_id
        JOIN objective_submissions os ON os.id = oa.submission_id
        WHERE os.student_name = ? AND os.homework_id IN (
          SELECT id FROM objective_homeworks WHERE class_id = ?
        )
      `).get(stu.student_name, stu.class_id) as { c: number }).c

      if (incompleteReviews > 3) {
        reasons.push(`${incompleteReviews}个未完成复习任务`)
      }

      // 检查最近是否缺交
      const recentHWCount = (db.prepare(`
        SELECT COUNT(*) as c FROM objective_homeworks
        WHERE class_id = ? AND status = 'published'
        AND created_at >= datetime('now', '-14 days', 'localtime')
      `).get(stu.class_id) as { c: number }).c

      const recentSubmitCount = (db.prepare(`
        SELECT COUNT(DISTINCT os.homework_id) as c
        FROM objective_submissions os
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE os.student_name = ? AND oh.class_id = ?
        AND os.submitted_at >= datetime('now', '-14 days', 'localtime')
      `).get(stu.student_name, stu.class_id) as { c: number }).c

      if (recentHWCount >= 2 && recentSubmitCount < recentHWCount - 1) {
        reasons.push('近期有缺交')
      }

      return {
        ...stu,
        reasons: reasons.length > 0 ? reasons : ['正确率偏低'],
      }
    })

    // 5. 待处理家长周报
    const pendingParentReports = db.prepare(`
      SELECT pr.id, pr.student_name, pr.report_type, pr.status, pr.created_at, pr.share_token,
        c.name as class_name
      FROM parent_reports pr
      LEFT JOIN students s ON s.name = pr.student_name
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE pr.status IN ('draft', 'pending_review')${scope.isAdmin ? '' : ' AND pr.owner_teacher_id = ?'}
      ORDER BY pr.created_at DESC
      LIMIT 10
    `).all(...(scope.isAdmin ? [] : [scope.teacherId])) as { id: number; student_name: string; report_type: string; status: string; created_at: string; share_token: string; class_name: string }[]

    // 6. 班级薄弱知识点汇总（最近7天）
    const classWeakPoints = db.prepare(`
      SELECT
        c.name as class_name,
        c.id as class_id,
        oa.knowledge_point,
        COUNT(*) as error_count,
        COUNT(DISTINCT os.student_name) as student_count
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE oa.is_correct = 0 AND oa.knowledge_point != ''
      AND os.submitted_at >= datetime('now', '-7 days', 'localtime')${ownerHwCond}
      GROUP BY c.id, oa.knowledge_point
      ORDER BY error_count DESC
      LIMIT 10
    `).all(...ownerHwParam) as { class_name: string; class_id: number; knowledge_point: string; error_count: number; student_count: number }[]

    void dateFilter // 保留旧变量以便未来扩展
    void ownerClassCond
    void ownerClassParam

    return NextResponse.json({
      overview: {
        pendingHomeworkReviews,
        pendingReportReviews,
        attentionCount,
        submissionRate,
        pendingFeedbackCount,
      },
      actionItems: {
        unreviewedHomeworks,
        pendingReports,
      },
      homeworksToDiscuss,
      studentsAttention: studentsWithReasons,
      pendingParentReports,
      classWeakPoints,
    })
  } catch (error: unknown) {
    return apiError(error, '工作台数据获取失败', '获取失败')
  }
}
