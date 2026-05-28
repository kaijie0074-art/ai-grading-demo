import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 获取跟进任务列表
export async function GET(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const status = req.nextUrl.searchParams.get('status')
    const priority = req.nextUrl.searchParams.get('priority')
    const classId = req.nextUrl.searchParams.get('classId')
    const taskType = req.nextUrl.searchParams.get('taskType')
    const studentName = req.nextUrl.searchParams.get('studentName')
    const studentId = req.nextUrl.searchParams.get('studentId')
    // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
    const includeArchived = req.nextUrl.searchParams.get('include_archived') === '1'

    let where = 'WHERE 1=1'
    const params: (string | number)[] = []

    if (!includeArchived) {
      where += ' AND archived = 0'
    }
    if (!scope.isAdmin) {
      where += ' AND owner_teacher_id = ?'
      params.push(scope.teacherId)
    }
    if (status) {
      where += ' AND status = ?'
      params.push(status)
    }
    if (priority) {
      where += ' AND priority = ?'
      params.push(priority)
    }
    if (classId) {
      where += ' AND class_id = ?'
      params.push(Number(classId))
    }
    if (taskType) {
      where += ' AND task_type = ?'
      params.push(taskType)
    }
    if (studentName) {
      where += ' AND student_name LIKE ?'
      params.push(`%${studentName}%`)
    }
    if (studentId) {
      where += ' AND student_id = ?'
      params.push(Number(studentId))
    }

    const tasks = db.prepare(`
      SELECT * FROM follow_up_tasks
      ${where}
      ORDER BY
        CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
        created_at DESC
    `).all(...params)

    // Also return summary counts (与列表一致，按是否包含归档过滤)
    const countsWhere: string[] = []
    const countsParams: (string | number)[] = []
    if (!includeArchived) countsWhere.push('archived = 0')
    if (!scope.isAdmin) {
      countsWhere.push('owner_teacher_id = ?')
      countsParams.push(scope.teacherId)
    }
    const countsWhereSql = countsWhere.length ? `WHERE ${countsWhere.join(' AND ')}` : ''
    const counts = db.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) as processing,
        SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) as done,
        SUM(CASE WHEN status = 'ignored' THEN 1 ELSE 0 END) as ignored,
        SUM(CASE WHEN priority = 'high' AND status IN ('pending', 'processing') THEN 1 ELSE 0 END) as high_pending,
        SUM(CASE WHEN priority = 'medium' AND status IN ('pending', 'processing') THEN 1 ELSE 0 END) as medium_pending,
        SUM(CASE WHEN priority = 'low' AND status IN ('pending', 'processing') THEN 1 ELSE 0 END) as low_pending
      FROM follow_up_tasks
      ${countsWhereSql}
    `).get(...countsParams)

    return NextResponse.json({ tasks, counts })
  } catch (error: unknown) {
    return apiError(error, '获取跟进任务失败', '获取失败')
  }
}
