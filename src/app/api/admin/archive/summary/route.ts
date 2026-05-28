import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * Group 5 (P1-B): 归档数据概览
 *
 * GET /api/admin/archive/summary
 * 返回各类已归档/活跃数据的数量。
 */

export async function GET() {
  try {
    const auth = await requireAdmin()
    if (auth instanceof NextResponse) return auth

    const summary = {
      classes: getCounts('classes'),
      students: getCounts('students'),
      objective_homeworks: getCounts('objective_homeworks'),
      parent_reports: getCounts('parent_reports'),
      class_teaching_reports: getCounts('class_teaching_reports'),
      follow_up_tasks: getCounts('follow_up_tasks'),
      questions: getCounts('questions'),
      exam_imports: getCounts('exam_imports'),
    }

    // 题库按 grade 分组（用于"按年级归档题目"功能的预览）
    const questionsByGrade = db.prepare(`
      SELECT
        COALESCE(NULLIF(grade, ''), '(未设置)') AS grade,
        SUM(CASE WHEN archived = 0 THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN archived = 1 THEN 1 ELSE 0 END) AS archived
      FROM questions
      GROUP BY grade
      ORDER BY grade
    `).all()

    return NextResponse.json({ summary, questionsByGrade })
  } catch (error: unknown) {
    return apiError(error, '获取归档概览错误', '获取失败')
  }
}

function getCounts(table: string): { active: number; archived: number } {
  // table 名来自代码内白名单，安全
  const row = db.prepare(`
    SELECT
      SUM(CASE WHEN archived = 0 THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN archived = 1 THEN 1 ELSE 0 END) AS archived
    FROM ${table}
  `).get() as { active: number | null; archived: number | null }
  return {
    active: row.active ?? 0,
    archived: row.archived ?? 0,
  }
}
