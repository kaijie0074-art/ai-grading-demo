import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * 学生详情 API
 * GET /api/students/[id] - 返回学生信息、批改记录、复习包、家长周报、错因统计
 * PUT /api/students/[id] - 更新学生信息
 * DELETE /api/students/[id] - 删除学生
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

    // 获取学生基本信息
    const student = db.prepare(`
      SELECT s.*, c.name as class_name
      FROM students s
      LEFT JOIN classes c ON s.class_id = c.id
      WHERE s.id = ?
    `).get(id) as Record<string, unknown> | undefined

    if (!student || !isOwnedBy(student as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }

    // 获取该学生所有批改记录
    const records = db.prepare(`
      SELECT gr.*,
        CASE WHEN rp.id IS NOT NULL THEN 1 ELSE 0 END as has_review_package
      FROM grading_records gr
      LEFT JOIN review_packages rp ON gr.id = rp.grading_record_id
      WHERE gr.student_id = ?
      ORDER BY gr.created_at DESC
    `).all(id)

    // 获取该学生关联的复习包
    const reviewPackages = db.prepare(`
      SELECT rp.*
      FROM review_packages rp
      JOIN grading_records gr ON rp.grading_record_id = gr.id
      WHERE gr.student_id = ?
      ORDER BY rp.created_at DESC
    `).all(id)

    // 获取该学生的家长周报
    const studentName = student.name as string
    const reports = db.prepare(`
      SELECT * FROM parent_reports
      WHERE student_name = ?
      ORDER BY created_at DESC
    `).all(studentName)

    // 该学生错因标签统计
    const errorTags = db.prepare(`
      SELECT primary_error_tag as tag, COUNT(*) as count
      FROM grading_records
      WHERE student_id = ? AND primary_error_tag != '无'
      GROUP BY primary_error_tag
      ORDER BY count DESC
    `).all(id) as { tag: string; count: number }[]

    return NextResponse.json({
      student,
      records,
      reviewPackages,
      reports,
      errorTags,
    })
  } catch (error: unknown) {
    return apiError(error, '获取学生详情错误', '获取失败')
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

    const student = db.prepare('SELECT * FROM students WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!student || !isOwnedBy(student as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }

    // Feature ④: 透传 parent_email；只在 body 显式带这个 key 时才覆盖，避免老调用方误清空
    const nextParentEmail = body.parent_email !== undefined
      ? (typeof body.parent_email === 'string' && body.parent_email.trim() ? body.parent_email.trim() : null)
      : (student.parent_email ?? null)

    db.prepare(`
      UPDATE students SET name = ?, class_id = ?, parent_email = ? WHERE id = ?
    `).run(
      body.name ?? student.name,
      body.class_id !== undefined ? (body.class_id || null) : student.class_id,
      nextParentEmail,
      id
    )

    return NextResponse.json({ message: '更新成功' })
  } catch (error: unknown) {
    return apiError(error, '更新学生错误', '更新失败')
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

    const student = db.prepare('SELECT owner_teacher_id FROM students WHERE id = ?').get(id) as { owner_teacher_id?: number | null } | undefined
    if (!student || !isOwnedBy(student, scope)) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }

    const result = db.prepare('DELETE FROM students WHERE id = ?').run(id)

    if (result.changes === 0) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }

    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除学生错误', '删除失败')
  }
}
