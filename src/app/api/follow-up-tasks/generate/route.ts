import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// POST: 生成课后跟进任务
export async function POST(_req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const insertTask = db.prepare(`
      INSERT INTO follow_up_tasks
        (task_type, title, description, student_id, student_name, class_id, class_name,
         homework_id, submission_id, knowledge_point, error_reason,
         related_entity_type, related_entity_id, priority, status, suggested_action, generated_by, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, 'rule', ?)
    `)

    const countPending = db.prepare(`
      SELECT COUNT(*) as c FROM follow_up_tasks
      WHERE task_type = ? AND student_id = ? AND related_entity_id = ? AND status IN ('pending', 'processing')
    `)

    let generated = 0
    // 非 admin：在所有源 SELECT 中加 owner_teacher_id 过滤
    const ownerCond = scope.isAdmin ? '' : ' AND oh.owner_teacher_id = ?'
    const ownerParams: unknown[] = scope.isAdmin ? [] : [scope.teacherId]

    // 1. Missing homework: students who didn't submit after homework deadline
    const closedHomeworks = db.prepare(`
      SELECT oh.id, oh.title, oh.class_id, c.name as class_name
      FROM objective_homeworks oh
      JOIN classes c ON c.id = oh.class_id
      WHERE oh.status = 'closed'${ownerCond}
    `).all(...ownerParams) as { id: number; title: string; class_id: number; class_name: string }[]

    for (const hw of closedHomeworks) {
      const studentsInClass = db.prepare(`
        SELECT id, name FROM students WHERE class_id = ?
      `).all(hw.class_id) as { id: number; name: string }[]

      for (const stu of studentsInClass) {
        const hasSubmitted = (db.prepare(`
          SELECT COUNT(*) as c FROM objective_submissions
          WHERE homework_id = ? AND student_name = ?
        `).get(hw.id, stu.name) as { c: number }).c > 0

        if (!hasSubmitted) {
          // Check consecutive missing homework
          const recentHWs = db.prepare(`
            SELECT oh.id FROM objective_homeworks oh
            WHERE oh.class_id = ? AND oh.status = 'closed'
            ORDER BY oh.created_at DESC LIMIT 3
          `).all(hw.class_id) as { id: number }[]

          let consecutiveMissing = 0
          for (const rhw of recentHWs) {
            const submitted = (db.prepare(`
              SELECT COUNT(*) as c FROM objective_submissions
              WHERE homework_id = ? AND student_name = ?
            `).get(rhw.id, stu.name) as { c: number }).c > 0
            if (!submitted) consecutiveMissing++
            else break
          }

          const priority = consecutiveMissing >= 2 ? 'high' : 'medium'
          const existing = (countPending.get('missing_homework', stu.id, hw.id) as { c: number }).c
          if (existing === 0) {
            insertTask.run(
              'missing_homework',
              `${stu.name} 未交作业: ${hw.title}`,
              `${stu.name} 未提交作业《${hw.title}》，请及时跟进。`,
              stu.id, stu.name, hw.id, hw.class_name,
              hw.id, null, '', '',
              'homework', hw.id,
              priority,
              `联系${stu.name}了解原因，督促补交作业`,
              scope.teacherId
            )
            generated++
          }
        }
      }
    }

    // 2. Low score: accuracy < 60% on a submission
    const submissions = db.prepare(`
      SELECT os.id as submission_id, os.student_name, os.homework_id, os.total_score, os.max_score,
        oh.title as hw_title, oh.class_id, c.name as class_name
      FROM objective_submissions os
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE 1=1${ownerCond}
    `).all(...ownerParams) as { submission_id: number; student_name: string; homework_id: number; total_score: number; max_score: number; hw_title: string; class_id: number; class_name: string }[]

    for (const sub of submissions) {
      if (sub.max_score <= 0) continue
      const accuracy = Math.round((sub.total_score / sub.max_score) * 100)
      if (accuracy >= 60) continue

      const student = db.prepare(`SELECT id FROM students WHERE name = ? AND class_id = ?`).get(sub.student_name, sub.class_id) as { id: number } | undefined
      if (!student) continue

      const priority = accuracy < 50 ? 'high' : 'medium'
      const existing = (countPending.get('low_score', student.id, sub.submission_id) as { c: number }).c
      if (existing === 0) {
        insertTask.run(
          'low_score',
          `${sub.student_name} 作业成绩偏低: ${sub.hw_title} (${accuracy}%)`,
          `${sub.student_name} 在作业《${sub.hw_title}》中正确率仅 ${accuracy}%，需要关注。`,
          student.id, sub.student_name, sub.homework_id, sub.class_name,
          sub.homework_id, sub.submission_id, '', '',
          'submission', sub.submission_id,
          priority,
          `分析${sub.student_name}的薄弱知识点，安排针对性辅导`,
          scope.teacherId
        )
        generated++
      }
    }

    // 3. Repeated knowledge error: same student, same knowledge_point, wrong count >= 3
    const knowledgeErrors = db.prepare(`
      SELECT
        os.student_name, oa.knowledge_point,
        oh.class_id, c.name as class_name,
        COUNT(*) as error_count
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE oa.is_correct = 0 AND oa.knowledge_point != ''${ownerCond}
      GROUP BY os.student_name, oa.knowledge_point, oh.class_id
      HAVING error_count >= 3
    `).all(...ownerParams) as { student_name: string; knowledge_point: string; class_id: number; class_name: string; error_count: number }[]

    for (const ke of knowledgeErrors) {
      const student = db.prepare(`SELECT id FROM students WHERE name = ? AND class_id = ?`).get(ke.student_name, ke.class_id) as { id: number } | undefined
      if (!student) continue

      // For repeated errors, use student_id + knowledge_point as related check
      const existingKP = db.prepare(`
        SELECT COUNT(*) as c FROM follow_up_tasks
        WHERE task_type = 'repeated_knowledge_error' AND student_id = ? AND knowledge_point = ? AND status IN ('pending', 'processing')
      `).get(student.id, ke.knowledge_point) as { c: number }

      if (existingKP.c === 0) {
        insertTask.run(
          'repeated_knowledge_error',
          `${ke.student_name} 反复出错: ${ke.knowledge_point} (${ke.error_count}次)`,
          `${ke.student_name} 在知识点"${ke.knowledge_point}"上已出错 ${ke.error_count} 次，需要重点关注。`,
          student.id, ke.student_name, ke.class_id, ke.class_name,
          null, null, ke.knowledge_point, '',
          'student_profile', student.id,
          'high',
          `针对"${ke.knowledge_point}"进行专项辅导和练习`,
          scope.teacherId
        )
        generated++
      }
    }

    // 4. Repeated error reason: same student, same error_reason from wrong_question_analyses, count >= 3
    const errorReasons = db.prepare(`
      SELECT
        os.student_name, wqa.primary_error_reason,
        oh.class_id, c.name as class_name,
        COUNT(*) as error_count
      FROM wrong_question_analyses wqa
      JOIN objective_answers oa ON oa.id = wqa.answer_id
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE wqa.primary_error_reason != ''${ownerCond}
      GROUP BY os.student_name, wqa.primary_error_reason, oh.class_id
      HAVING error_count >= 3
    `).all(...ownerParams) as { student_name: string; primary_error_reason: string; class_id: number; class_name: string; error_count: number }[]

    for (const er of errorReasons) {
      const student = db.prepare(`SELECT id FROM students WHERE name = ? AND class_id = ?`).get(er.student_name, er.class_id) as { id: number } | undefined
      if (!student) continue

      const existingER = db.prepare(`
        SELECT COUNT(*) as c FROM follow_up_tasks
        WHERE task_type = 'repeated_error_reason' AND student_id = ? AND error_reason = ? AND status IN ('pending', 'processing')
      `).get(student.id, er.primary_error_reason) as { c: number }

      if (existingER.c === 0) {
        insertTask.run(
          'repeated_error_reason',
          `${er.student_name} 高频错因: ${er.primary_error_reason} (${er.error_count}次)`,
          `${er.student_name} 因"${er.primary_error_reason}"导致错误 ${er.error_count} 次，需要针对性干预。`,
          student.id, er.student_name, er.class_id, er.class_name,
          null, null, '', er.primary_error_reason,
          'student_profile', student.id,
          'medium',
          `分析${er.student_name}${er.primary_error_reason}的具体表现，制定干预方案`,
          scope.teacherId
        )
        generated++
      }
    }

    // 5. Practice incomplete: practice_questions generated but no practice_attempts after 2+ days
    const unpracticed = db.prepare(`
      SELECT
        pq.answer_id,
        os.student_name, os.homework_id,
        oh.class_id, c.name as class_name,
        MIN(os.submitted_at) as practice_created
      FROM practice_questions pq
      JOIN objective_answers oa ON oa.id = pq.answer_id
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE pq.answer_id NOT IN (SELECT DISTINCT answer_id FROM practice_attempts)
      AND os.submitted_at <= datetime('now', '-2 days', 'localtime')${ownerCond}
      GROUP BY pq.answer_id
    `).all(...ownerParams) as { answer_id: number; student_name: string; homework_id: number; class_id: number; class_name: string; practice_created: string }[]

    for (const up of unpracticed) {
      const student = db.prepare(`SELECT id FROM students WHERE name = ? AND class_id = ?`).get(up.student_name, up.class_id) as { id: number } | undefined
      if (!student) continue

      const existing = (countPending.get('practice_incomplete', student.id, up.answer_id) as { c: number }).c
      if (existing === 0) {
        insertTask.run(
          'practice_incomplete',
          `${up.student_name} 练习未完成`,
          `${up.student_name} 有练习题生成已超过2天但未完成练习。`,
          student.id, up.student_name, up.class_id, up.class_name,
          up.homework_id, null, '', '',
          'submission', up.answer_id,
          'medium',
          `提醒${up.student_name}完成练习题`,
          scope.teacherId
        )
        generated++
      }
    }

    // 6. Review task pending: objective_review_packages exist but not completed, and older than 2 days
    const pendingReviews = db.prepare(`
      SELECT
        orp.id as review_id, orp.answer_id, orp.created_at,
        os.student_name, os.homework_id,
        oh.class_id, c.name as class_name
      FROM objective_review_packages orp
      JOIN objective_answers oa ON oa.id = orp.answer_id
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      JOIN classes c ON c.id = oh.class_id
      WHERE orp.created_at <= datetime('now', '-2 days', 'localtime')${ownerCond}
    `).all(...ownerParams) as { review_id: number; answer_id: number; created_at: string; student_name: string; homework_id: number; class_id: number; class_name: string }[]

    for (const pr of pendingReviews) {
      const student = db.prepare(`SELECT id FROM students WHERE name = ? AND class_id = ?`).get(pr.student_name, pr.class_id) as { id: number } | undefined
      if (!student) continue

      const existing = (countPending.get('review_task_pending', student.id, pr.review_id) as { c: number }).c
      if (existing === 0) {
        // Check if overdue 3+ days for high priority
        const daysOld = (db.prepare(`
          SELECT CAST(julianday('now', 'localtime') - julianday(?) AS INTEGER) as days
        `).get(pr.created_at) as { days: number }).days || 0
        const priority = daysOld >= 3 ? 'high' : 'medium'

        insertTask.run(
          'review_task_pending',
          `${pr.student_name} 复习任务未完成`,
          `${pr.student_name} 有复习任务已超过 ${daysOld} 天未完成。`,
          student.id, pr.student_name, pr.class_id, pr.class_name,
          pr.homework_id, null, '', '',
          'review_task', pr.review_id,
          priority,
          `督促${pr.student_name}完成复习任务`,
          scope.teacherId
        )
        generated++
      }
    }

    // 7. Report pending review: parent_reports with status='draft' or 'pending_review'
    const reportOwnerCond = scope.isAdmin ? '' : ' AND pr.owner_teacher_id = ?'
    const reportOwnerParams: unknown[] = scope.isAdmin ? [] : [scope.teacherId]
    const draftReports = db.prepare(`
      SELECT pr.id, pr.student_name, pr.status, pr.created_at,
        s.class_id, c.name as class_name
      FROM parent_reports pr
      LEFT JOIN students s ON s.name = pr.student_name
      LEFT JOIN classes c ON c.id = s.class_id
      WHERE pr.status IN ('draft', 'pending_review')${reportOwnerCond}
    `).all(...reportOwnerParams) as { id: number; student_name: string; status: string; created_at: string; class_id: number | null; class_name: string | null }[]

    for (const rpt of draftReports) {
      const studentId = rpt.class_id
        ? (db.prepare(`SELECT id FROM students WHERE name = ? AND class_id = ?`).get(rpt.student_name, rpt.class_id) as { id: number } | undefined)?.id
        : null

      if (!studentId) continue

      const existing = (countPending.get('report_pending_review', studentId, rpt.id) as { c: number }).c
      if (existing === 0) {
        insertTask.run(
          'report_pending_review',
          `周报待审核: ${rpt.student_name}`,
          `${rpt.student_name}的家长周报状态为"${rpt.status === 'draft' ? '草稿' : '待审核'}"，请审核。`,
          studentId, rpt.student_name, rpt.class_id || null, rpt.class_name || '',
          null, null, '', '',
          'parent_report', rpt.id,
          'low',
          `审核${rpt.student_name}的家长周报`,
          scope.teacherId
        )
        generated++
      }
    }

    return NextResponse.json({
      success: true,
      generated,
      message: `成功生成 ${generated} 条跟进任务`,
    })
  } catch (error: unknown) {
    return apiError(error, '生成跟进任务失败', '生成任务失败')
  }
}
