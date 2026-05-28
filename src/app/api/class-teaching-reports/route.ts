import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 获取班级教学报告列表
export async function GET(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const classId = req.nextUrl.searchParams.get('classId')
    // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
    const includeArchived = req.nextUrl.searchParams.get('include_archived') === '1'

    let where = 'WHERE 1=1'
    const params: (string | number)[] = []

    if (!includeArchived) {
      where += ' AND archived = 0'
    }
    if (classId) {
      where += ' AND class_id = ?'
      params.push(Number(classId))
    }
    if (!scope.isAdmin) {
      where += ' AND owner_teacher_id = ?'
      params.push(scope.teacherId)
    }

    const reports = db.prepare(`
      SELECT id, class_id, class_name, subject, report_scope, start_date, end_date, status, created_at, reviewed_at
      FROM class_teaching_reports
      ${where}
      ORDER BY created_at DESC
    `).all(...params)

    return NextResponse.json(reports)
  } catch (error: unknown) {
    return apiError(error, '获取教学报告列表失败', '获取失败')
  }
}
