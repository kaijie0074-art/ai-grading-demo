import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

export async function GET(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const { searchParams } = new URL(request.url)
    const view = searchParams.get('view') || 'overview'
    const classId = searchParams.get('class_id')
    const studentName = searchParams.get('student_name')

    // owner 过滤片段：基于 objective_homeworks.owner_teacher_id 过滤 submissions/answers，
    // 基于 classes.owner_teacher_id 过滤 classes 自身
    const ownerHwCond = scope.isAdmin ? '' : ' AND oh.owner_teacher_id = ?'
    const ownerHwParam: unknown[] = scope.isAdmin ? [] : [scope.teacherId]
    const ownerClassCond = scope.isAdmin ? '' : ' AND c.owner_teacher_id = ?'
    const ownerClassParam: unknown[] = scope.isAdmin ? [] : [scope.teacherId]

    // ========== 总览 ==========
    if (view === 'overview') {
      // 班级数：以 classes 表为准，新建但还没派作业的班级也算数。
      const classCount = (db.prepare(`
        SELECT COUNT(*) as c FROM classes c WHERE 1=1${ownerClassCond}
      `).get(...ownerClassParam) as { c: number }).c

      // 学生数：以 students 表为准（按班级 owner 隔离），未提交过作业的学生也算数。
      const studentCount = (db.prepare(`
        SELECT COUNT(*) as c FROM students s
        JOIN classes c ON c.id = s.class_id
        WHERE 1=1${ownerClassCond}
      `).get(...ownerClassParam) as { c: number }).c

      const homeworkCount = (db.prepare(`
        SELECT COUNT(*) as c FROM objective_homeworks oh WHERE 1=1${ownerHwCond}
      `).get(...ownerHwParam) as { c: number }).c
      const submissionCount = (db.prepare(`
        SELECT COUNT(*) as c FROM objective_submissions os
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE 1=1${ownerHwCond}
      `).get(...ownerHwParam) as { c: number }).c

      return NextResponse.json({
        view: 'overview',
        stats: { classCount, studentCount, homeworkCount, submissionCount },
      })
    }

    // ========== 班级列表 ==========
    if (view === 'classes') {
      // LEFT JOIN：没派作业 / 没提交的班级也要出现在列表里（人数和正确率显示 0）。
      const classes = db.prepare(`
        SELECT
          c.id, c.name,
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(DISTINCT s.id) as student_count,
          COALESCE(ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / NULLIF(COUNT(oa.id), 0), 1), 0) as avg_correctness
        FROM classes c
        LEFT JOIN students s ON s.class_id = c.id
        LEFT JOIN objective_homeworks oh ON oh.class_id = c.id
        LEFT JOIN objective_submissions os ON os.homework_id = oh.id
        LEFT JOIN objective_answers oa ON oa.submission_id = os.id
        WHERE 1=1${ownerClassCond}
        GROUP BY c.id
        ORDER BY submission_count DESC, c.id DESC
      `).all(...ownerClassParam)
      return NextResponse.json({ view: 'classes', classes })
    }

    // ========== 某个班级详情 ==========
    if (view === 'class' && classId) {
      const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(classId) as Record<string, unknown> | undefined
      if (!cls || !isOwnedBy(cls as { owner_teacher_id?: number | null }, scope)) {
        return NextResponse.json({ error: '班级不存在' }, { status: 404 })
      }

      const summary = db.prepare(`
        SELECT
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(DISTINCT os.student_name) as student_count,
          COUNT(oa.id) as answer_count,
          SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) as correct_count,
          ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as avg_correctness
        FROM objective_submissions os
        JOIN objective_answers oa ON oa.submission_id = os.id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE oh.class_id = ?
      `).get(classId) as Record<string, unknown>

      const weakPoints = db.prepare(`
        SELECT oa.knowledge_point as tag, COUNT(*) as count
        FROM objective_answers oa
        JOIN objective_submissions os ON os.id = oa.submission_id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE oh.class_id = ? AND oa.is_correct = 0 AND oa.knowledge_point != ''
        GROUP BY oa.knowledge_point
        ORDER BY count DESC
        LIMIT 10
      `).all(classId) as { tag: string; count: number }[]

      const students = db.prepare(`
        SELECT
          os.student_name,
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(oa.id) as answer_count,
          SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) as correct_count,
          ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as correctness_rate
        FROM objective_submissions os
        JOIN objective_answers oa ON oa.submission_id = os.id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE oh.class_id = ?
        GROUP BY os.student_name
        ORDER BY correctness_rate ASC
      `).all(classId) as Record<string, unknown>[]

      for (const stu of students) {
        const name = stu.student_name as string
        stu.weakPoints = db.prepare(`
          SELECT oa.knowledge_point as tag, COUNT(*) as count
          FROM objective_answers oa
          JOIN objective_submissions os ON os.id = oa.submission_id
          JOIN objective_homeworks oh ON oh.id = os.homework_id
          WHERE oh.class_id = ? AND os.student_name = ? AND oa.is_correct = 0 AND oa.knowledge_point != ''
          GROUP BY oa.knowledge_point ORDER BY count DESC LIMIT 3
        `).all(classId, name)
      }

      return NextResponse.json({ view: 'class', class: cls, summary, weakPoints, students })
    }

    // ========== 学生列表 ==========
    if (view === 'students') {
      const students = db.prepare(`
        SELECT
          os.student_name,
          c.name as class_name,
          c.id as class_id,
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(oa.id) as answer_count,
          ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as correctness_rate
        FROM objective_submissions os
        JOIN objective_answers oa ON oa.submission_id = os.id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        JOIN classes c ON c.id = oh.class_id
        WHERE 1=1${ownerHwCond}
        GROUP BY os.student_name, c.id
        ORDER BY os.student_name, correctness_rate ASC
      `).all(...ownerHwParam)
      return NextResponse.json({ view: 'students', students })
    }

    // ========== 某个学生详情 ==========
    if (view === 'student' && studentName) {
      // 非 admin 时仅看自己 own 的提交（通过 homework owner 过滤）
      const subOwnerCond = scope.isAdmin ? '' : ' AND oh.owner_teacher_id = ?'
      const subOwnerParam: unknown[] = scope.isAdmin ? [] : [scope.teacherId]

      const summary = db.prepare(`
        SELECT
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(oa.id) as answer_count,
          SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) as correct_count,
          ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as correctness_rate
        FROM objective_submissions os
        JOIN objective_answers oa ON oa.submission_id = os.id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE os.student_name = ?${subOwnerCond}
      `).get(studentName, ...subOwnerParam) as Record<string, unknown>

      const weakPoints = db.prepare(`
        SELECT oa.knowledge_point as tag, COUNT(*) as count
        FROM objective_answers oa
        JOIN objective_submissions os ON os.id = oa.submission_id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE os.student_name = ? AND oa.is_correct = 0 AND oa.knowledge_point != ''${subOwnerCond}
        GROUP BY oa.knowledge_point ORDER BY count DESC LIMIT 10
      `).all(studentName, ...subOwnerParam) as { tag: string; count: number }[]

      // 提交历史
      const submissions = db.prepare(`
        SELECT os.id, os.submitted_at, os.total_score, os.max_score, oh.title as homework_title, oh.id as homework_id
        FROM objective_submissions os
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE os.student_name = ?${subOwnerCond}
        ORDER BY os.submitted_at DESC
      `).all(studentName, ...subOwnerParam) as Record<string, unknown>[]

      // 每次提交的答题详情
      const submissionDetails: Record<number, Record<string, unknown>[]> = {}
      for (const sub of submissions) {
        const sid = sub.id as number
        submissionDetails[sid] = db.prepare(`
          SELECT oa.*, q.question_text, q.question_type, q.options, q.explanation as question_explanation, q.order_index
          FROM objective_answers oa
          JOIN objective_questions q ON q.id = oa.question_id
          WHERE oa.submission_id = ?
          ORDER BY q.order_index
        `).all(sid) as Record<string, unknown>[]
      }

      // AI 问题分析
      const problems = db.prepare(`
        SELECT wqa.problem_reflected, wqa.test_point, oa.knowledge_point, q.question_text
        FROM wrong_question_analyses wqa
        JOIN objective_answers oa ON oa.id = wqa.answer_id
        JOIN objective_submissions os ON os.id = oa.submission_id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        JOIN objective_questions q ON q.id = oa.question_id
        WHERE os.student_name = ? AND wqa.problem_reflected != ''${subOwnerCond}
        ORDER BY wqa.created_at DESC
      `).all(studentName, ...subOwnerParam) as Record<string, unknown>[]

      return NextResponse.json({
        view: 'student',
        student_name: studentName,
        summary,
        weakPoints,
        submissions: submissions.map(sub => ({
          ...sub,
          details: submissionDetails[sub.id as number] || [],
        })),
        problems,
      })
    }

    // ========== 班级学情看板 ==========
    if (view === 'class_analytics' && classId) {
      const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(classId) as Record<string, unknown> | undefined
      if (!cls || !isOwnedBy(cls as { owner_teacher_id?: number | null }, scope)) {
        return NextResponse.json({ error: '班级不存在' }, { status: 404 })
      }

      const startDate = searchParams.get('start_date') || ''
      const endDate = searchParams.get('end_date') || ''

      let hwFilter = 'oh.class_id = ?'
      const hwParams: (string | number)[] = [classId]
      if (startDate) { hwFilter += ` AND oh.created_at >= ?`; hwParams.push(startDate) }
      if (endDate) { hwFilter += ` AND oh.created_at <= ?`; hwParams.push(endDate + ' 23:59:59') }

      const homeworks = db.prepare(`SELECT oh.id, oh.title, oh.created_at FROM objective_homeworks oh WHERE ${hwFilter} ORDER BY oh.created_at DESC`).all(...hwParams) as { id: number; title: string; created_at: string }[]
      const hwIds = homeworks.map(h => h.id)

      if (hwIds.length === 0) {
        return NextResponse.json({ view: 'class_analytics', class: cls, summary: null, topWrongQuestions: [], weakPoints: [], focusStudents: [] })
      }

      const placeholders = hwIds.map(() => '?').join(',')

      // 汇总统计
      const summary = db.prepare(`
        SELECT
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(DISTINCT os.student_name) as student_count,
          COUNT(oa.id) as answer_count,
          SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) as correct_count,
          ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as avg_correctness,
          SUM(CASE WHEN oa.is_correct = 0 THEN 1 ELSE 0 END) as wrong_count
        FROM objective_submissions os
        JOIN objective_answers oa ON oa.submission_id = os.id
        WHERE os.homework_id IN (${placeholders})
      `).get(...hwIds) as Record<string, unknown>

      // 高频错题 Top 10
      const topWrongQuestions = db.prepare(`
        SELECT
          q.question_text, q.knowledge_point, q.order_index, oh.title as homework_title,
          COUNT(*) as error_count,
          ROUND(100.0 * COUNT(*) / (SELECT COUNT(DISTINCT os2.id) FROM objective_submissions os2 WHERE os2.homework_id IN (${placeholders})), 1) as error_rate
        FROM objective_answers oa
        JOIN objective_submissions os ON os.id = oa.submission_id
        JOIN objective_questions q ON q.id = oa.question_id
        JOIN objective_homeworks oh ON oh.id = os.homework_id
        WHERE os.homework_id IN (${placeholders}) AND oa.is_correct = 0
        GROUP BY q.id
        ORDER BY error_count DESC
        LIMIT 10
      `).all(...hwIds, ...hwIds) as Record<string, unknown>[]

      // 薄弱知识点
      const weakPoints = db.prepare(`
        SELECT
          oa.knowledge_point,
          COUNT(*) as error_count,
          COUNT(DISTINCT os.student_name) as student_count,
          COUNT(DISTINCT q.id) as question_count
        FROM objective_answers oa
        JOIN objective_submissions os ON os.id = oa.submission_id
        JOIN objective_questions q ON q.id = oa.question_id
        WHERE os.homework_id IN (${placeholders}) AND oa.is_correct = 0 AND oa.knowledge_point != ''
        GROUP BY oa.knowledge_point
        ORDER BY error_count DESC
        LIMIT 10
      `).all(...hwIds) as Record<string, unknown>[]

      // 班级高频错因
      const classErrorReasons = db.prepare(`
        SELECT
          wqa.primary_error_reason as reason,
          COUNT(*) as count,
          COUNT(DISTINCT os.student_name) as student_count
        FROM wrong_question_analyses wqa
        JOIN objective_answers oa ON oa.id = wqa.answer_id
        JOIN objective_submissions os ON os.id = oa.submission_id
        WHERE os.homework_id IN (${placeholders}) AND wqa.primary_error_reason != ''
        GROUP BY wqa.primary_error_reason
        ORDER BY count DESC
        LIMIT 5
      `).all(...hwIds) as { reason: string; count: number; student_count: number }[]

      // 重点关注学生
      const allStudents = db.prepare(`
        SELECT
          os.student_name,
          COUNT(DISTINCT os.id) as submission_count,
          COUNT(oa.id) as answer_count,
          SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) as correct_count,
          ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as correctness_rate
        FROM objective_submissions os
        JOIN objective_answers oa ON oa.submission_id = os.id
        WHERE os.homework_id IN (${placeholders})
        GROUP BY os.student_name
      `).all(...hwIds) as { student_name: string; submission_count: number; answer_count: number; correct_count: number; correctness_rate: number }[]

      const focusStudents = allStudents.filter(s => s.correctness_rate < 60)

      // 练习完成率
      const practiceStats = db.prepare(`
        SELECT
          COUNT(DISTINCT pa.id) as practice_count,
          COUNT(DISTINCT CASE WHEN pa.correct_count = pa.total_count THEN pa.id END) as mastered_count
        FROM practice_attempts pa
        JOIN objective_answers oa ON oa.id = pa.answer_id
        JOIN objective_submissions os ON os.id = oa.submission_id
        WHERE os.homework_id IN (${placeholders})
      `).get(...hwIds) as { practice_count: number; mastered_count: number }

      // 家长周报数
      const reportCount = db.prepare(`
        SELECT COUNT(*) as c FROM parent_reports pr
        WHERE pr.homework_id IN (${placeholders}) OR pr.submission_id IN (
          SELECT os.id FROM objective_submissions os WHERE os.homework_id IN (${placeholders})
        )
      `).get(...hwIds, ...hwIds) as { c: number }

      return NextResponse.json({
        view: 'class_analytics',
        class: cls,
        summary: {
          ...summary,
          homework_count: homeworks.length,
          practice_count: practiceStats.practice_count,
          mastered_count: practiceStats.mastered_count,
          report_count: reportCount.c,
        },
        topWrongQuestions,
        weakPoints,
        classErrorReasons,
        focusStudents,
      })
    }

    return NextResponse.json({ error: '无效的 view 参数' }, { status: 400 })
  } catch (error: unknown) {
    return apiError(error, '获取看板数据错误', '获取失败')
  }
}
