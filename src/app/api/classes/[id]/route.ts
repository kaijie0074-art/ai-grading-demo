import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * 班级详情 API
 * GET /api/classes/[id] - 返回班级信息、学生列表及班级学习分析
 * PUT /api/classes/[id] - 更新班级信息
 * DELETE /api/classes/[id] - 删除班级
 *
 * Step 2: 加入 owner 校验，非 owner 返回 404（不暴露存在性）。
 */

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const cls = db.prepare(`
      SELECT c.*,
        (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id) as student_count
      FROM classes c WHERE c.id = ?
    `).get(id) as Record<string, unknown> | undefined

    if (!cls || !isOwnedBy(cls as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '班级不存在' }, { status: 404 })
    }

    // 获取班级下所有学生及其批改统计
    const students = db.prepare(`
      SELECT
        s.id,
        s.name,
        COUNT(gr.id) as grading_count,
        ROUND(AVG(CASE WHEN gr.is_correct = 1 THEN 100.0 ELSE 0.0 END), 1) as correctness_rate
      FROM students s
      LEFT JOIN grading_records gr ON gr.student_id = s.id
      WHERE s.class_id = ?
      GROUP BY s.id
      ORDER BY s.name
    `).all(id)

    // 班级学习分析
    const analyticsRow = db.prepare(`
      SELECT
        COUNT(gr.id) as totalGraded,
        SUM(CASE WHEN gr.is_correct = 0 THEN 1 ELSE 0 END) as totalWrong,
        ROUND(AVG(CASE WHEN gr.is_correct = 1 THEN 100.0 ELSE 0.0 END), 1) as avgCorrectness
      FROM grading_records gr
      JOIN students s ON gr.student_id = s.id
      WHERE s.class_id = ?
    `).get(id) as Record<string, unknown> | undefined

    // 班级常见错因
    const topErrorTags = db.prepare(`
      SELECT gr.primary_error_tag as tag, COUNT(*) as count
      FROM grading_records gr
      JOIN students s ON gr.student_id = s.id
      WHERE s.class_id = ? AND gr.primary_error_tag != '无'
      GROUP BY gr.primary_error_tag
      ORDER BY count DESC
      LIMIT 5
    `).all(id)

    return NextResponse.json({
      classInfo: cls,
      students,
      analytics: {
        totalGraded: (analyticsRow?.totalGraded as number) || 0,
        totalWrong: (analyticsRow?.totalWrong as number) || 0,
        avgCorrectness: (analyticsRow?.avgCorrectness as number) || 0,
        topErrorTags,
      },
    })
  } catch (error: unknown) {
    return apiError(error, '获取班级详情错误', '获取失败')
  }
}

export async function PUT(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const body = await request.json()

    const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!cls || !isOwnedBy(cls as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '班级不存在' }, { status: 404 })
    }

    db.prepare(`
      UPDATE classes SET name = ?, subject = ?, grade = ?, description = ? WHERE id = ?
    `).run(
      body.name ?? cls.name,
      body.subject ?? cls.subject,
      body.grade ?? cls.grade,
      body.description ?? cls.description ?? '',
      id
    )

    return NextResponse.json({ message: '更新成功' })
  } catch (error: unknown) {
    return apiError(error, '更新班级错误', '更新失败')
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const cls = db.prepare('SELECT owner_teacher_id FROM classes WHERE id = ?').get(id) as { owner_teacher_id?: number | null } | undefined
    if (!cls || !isOwnedBy(cls, scope)) {
      return NextResponse.json({ error: '班级不存在' }, { status: 404 })
    }

    // 检查关联数据
    const questionCount = (db.prepare('SELECT COUNT(*) as count FROM questions WHERE class_id = ?').get(id) as { count: number }).count
    const gradingCount = (db.prepare('SELECT COUNT(*) as count FROM grading_records WHERE class_id = ?').get(id) as { count: number }).count
    const relatedCount = questionCount + gradingCount

    const result = db.prepare('DELETE FROM classes WHERE id = ?').run(id)

    if (result.changes === 0) {
      return NextResponse.json({ error: '班级不存在' }, { status: 404 })
    }

    return NextResponse.json({ message: '删除成功', relatedCount })
  } catch (error: unknown) {
    return apiError(error, '删除班级错误', '删除失败')
  }
}
