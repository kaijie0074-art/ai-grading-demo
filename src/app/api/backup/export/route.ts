import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * 数据导出 API
 * GET /api/backup/export
 *
 * 导出全部业务表（25 张）为 JSON 格式。
 * 与 /api/backup/import 配套，必须保持表清单一致，否则恢复后会数据错乱。
 *
 * 鉴权：整库导出含全部教师数据，仅限 admin。
 */

// 全量业务表清单。新增表时需在 import 路由的 CLEAR_ORDER 和 INSERT 配置中同步添加。
const TABLES = [
  'classes',
  'students',
  'questions',
  'grading_records',
  'review_packages',
  // homeworks / homework_submissions 是旧版单题作业系统遗留表，已退役，不再纳入备份
  'parent_reports',
  'report_templates',
  'objective_homeworks',
  'objective_questions',
  'objective_submissions',
  'objective_answers',
  'objective_review_packages',
  'wrong_question_analyses',
  'practice_questions',
  'practice_attempts',
  'class_teaching_reports',
  'follow_up_tasks',
  'student_notes',
  'student_ai_profiles',
  'error_reason_tags',
  'exam_imports',
  'imported_questions',
  'generated_similar_questions',
] as const

export async function GET() {
  try {
    const scope = await requireAdmin()
    if (scope instanceof NextResponse) return scope

    const tables: Record<string, unknown[]> = {}
    for (const name of TABLES) {
      tables[name] = db.prepare(`SELECT * FROM ${name} ORDER BY id`).all()
    }

    const backup = {
      version: '3.0',
      exported_at: new Date().toISOString(),
      tables,
    }

    const json = JSON.stringify(backup, null, 2)

    return new NextResponse(json, {
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="backup-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    })
  } catch (error: unknown) {
    return apiError(error, '导出数据错误', '导出失败')
  }
}
