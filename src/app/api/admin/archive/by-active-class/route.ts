import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * Group 5 (P1-B): 按"活跃班级"批量归档
 *
 * POST /api/admin/archive/by-active-class
 * body: { activeClassIds: number[] }
 *
 * 逻辑：
 * - 不在 activeClassIds 里的 class 设 archived=1
 * - 这些被归档班级关联的 students/objective_homeworks/class_teaching_reports/follow_up_tasks/exam_imports 都 archived=1
 * - parent_reports：通过 student_name 关联（系统是名字匹配），归档"不在活跃班级"的学生关联周报
 * - questions：跨班复用，**不主动归档**（用单独的 /questions-by-grade 接口）
 *
 * 同时把 activeClassIds 里的 class 及其关联数据恢复（archived=0），让老师勾选/取消都生效。
 */

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin()
    if (auth instanceof NextResponse) return auth

    const body = await req.json()
    const { activeClassIds } = body as { activeClassIds?: number[] }

    if (!Array.isArray(activeClassIds)) {
      return NextResponse.json({ error: 'activeClassIds 必填为数组（可为空）' }, { status: 400 })
    }

    const stats = {
      classes_archived: 0,
      classes_restored: 0,
      students_archived: 0,
      students_restored: 0,
      objective_homeworks_archived: 0,
      objective_homeworks_restored: 0,
      class_teaching_reports_archived: 0,
      class_teaching_reports_restored: 0,
      follow_up_tasks_archived: 0,
      follow_up_tasks_restored: 0,
      exam_imports_archived: 0,
      exam_imports_restored: 0,
      parent_reports_archived: 0,
      parent_reports_restored: 0,
    }

    const tx = db.transaction(() => {
      // 1) 取所有班级
      const allClasses = db.prepare('SELECT id FROM classes').all() as { id: number }[]
      const activeSet = new Set(activeClassIds)
      const inactiveIds = allClasses.map(c => c.id).filter(id => !activeSet.has(id))
      const activeIds = allClasses.map(c => c.id).filter(id => activeSet.has(id))

      // 2) 归档非活跃班级
      if (inactiveIds.length > 0) {
        const ph = inactiveIds.map(() => '?').join(',')
        stats.classes_archived = db.prepare(
          `UPDATE classes SET archived = 1 WHERE id IN (${ph})`
        ).run(...inactiveIds).changes

        stats.students_archived = db.prepare(
          `UPDATE students SET archived = 1 WHERE class_id IN (${ph})`
        ).run(...inactiveIds).changes

        stats.objective_homeworks_archived = db.prepare(
          `UPDATE objective_homeworks SET archived = 1 WHERE class_id IN (${ph})`
        ).run(...inactiveIds).changes

        stats.class_teaching_reports_archived = db.prepare(
          `UPDATE class_teaching_reports SET archived = 1 WHERE class_id IN (${ph})`
        ).run(...inactiveIds).changes

        stats.follow_up_tasks_archived = db.prepare(
          `UPDATE follow_up_tasks SET archived = 1 WHERE class_id IN (${ph})`
        ).run(...inactiveIds).changes

        stats.exam_imports_archived = db.prepare(
          `UPDATE exam_imports SET archived = 1 WHERE class_id IN (${ph})`
        ).run(...inactiveIds).changes

        // parent_reports：通过 student_name 反查；归档"属于已归档学生"的周报
        stats.parent_reports_archived = db.prepare(`
          UPDATE parent_reports SET archived = 1
          WHERE student_name IN (
            SELECT name FROM students WHERE archived = 1
          )
        `).run().changes
      }

      // 3) 恢复活跃班级及其关联数据（让老师改主意时能回滚）
      if (activeIds.length > 0) {
        const ph = activeIds.map(() => '?').join(',')
        stats.classes_restored = db.prepare(
          `UPDATE classes SET archived = 0 WHERE id IN (${ph})`
        ).run(...activeIds).changes

        stats.students_restored = db.prepare(
          `UPDATE students SET archived = 0 WHERE class_id IN (${ph})`
        ).run(...activeIds).changes

        stats.objective_homeworks_restored = db.prepare(
          `UPDATE objective_homeworks SET archived = 0 WHERE class_id IN (${ph})`
        ).run(...activeIds).changes

        stats.class_teaching_reports_restored = db.prepare(
          `UPDATE class_teaching_reports SET archived = 0 WHERE class_id IN (${ph})`
        ).run(...activeIds).changes

        stats.follow_up_tasks_restored = db.prepare(
          `UPDATE follow_up_tasks SET archived = 0 WHERE class_id IN (${ph})`
        ).run(...activeIds).changes

        stats.exam_imports_restored = db.prepare(
          `UPDATE exam_imports SET archived = 0 WHERE class_id IN (${ph})`
        ).run(...activeIds).changes

        // 恢复活跃班级学生关联的 parent_reports
        stats.parent_reports_restored = db.prepare(`
          UPDATE parent_reports SET archived = 0
          WHERE student_name IN (
            SELECT name FROM students WHERE archived = 0
          )
        `).run().changes
      }
    })

    tx()

    return NextResponse.json({ ok: true, stats })
  } catch (error: unknown) {
    return apiError(error, '按活跃班级归档错误')
  }
}
