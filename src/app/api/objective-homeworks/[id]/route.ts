import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { getStudentSession } from '@/lib/student-session'

// GET: 获取客观题作业详情（含题目和提交记录）
// security:
// - 教师 session：教师视角，owner 必须匹配（admin 跳过），返回完整数据 + submissions 列表
// - 学生 session：学生视角，只返回作业 + 题干 + 选项，剥掉 standard_answer / explanation / score
// - 都没有：401（旧版允许匿名读完整题目+答案，相当于 IDOR）
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { id } = params
  const hw = db.prepare(`
    SELECT h.*, c.name AS class_name
    FROM objective_homeworks h
    LEFT JOIN classes c ON c.id = h.class_id
    WHERE h.id = ?
  `).get(id) as Record<string, unknown> | undefined

  if (!hw) return NextResponse.json({ error: '作业不存在' }, { status: 404 })

  const currentUser = await getCurrentUser()
  if (currentUser) {
    // 教师视角：owner 必须匹配
    const isAdmin = !!currentUser.is_admin
    if (!isAdmin && hw.owner_teacher_id != null && hw.owner_teacher_id !== currentUser.id) {
      return NextResponse.json({ error: '作业不存在' }, { status: 404 })
    }
    const questions = db.prepare(`
      SELECT * FROM objective_questions WHERE homework_id = ? ORDER BY order_index
    `).all(id)
    const submissions = db.prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM objective_answers a WHERE a.submission_id = s.id AND a.is_correct = 1) AS correct_count,
        (SELECT COUNT(*) FROM objective_answers a WHERE a.submission_id = s.id) AS total_count
      FROM objective_submissions s
      WHERE s.homework_id = ?
      ORDER BY s.submitted_at DESC
    `).all(id)
    return NextResponse.json({ ...hw, questions, submissions })
  }

  // 学生 / 家长视角：需要 student session 才能读，且只返回非敏感字段
  const studentSession = await getStudentSession(req)
  if (!studentSession) {
    return NextResponse.json({ error: '请先登录' }, { status: 401 })
  }
  // 学生只能读自己班级的作业
  if (studentSession.class_id != null && hw.class_id != null && hw.class_id !== studentSession.class_id) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }

  // 剥掉答案/解析/分值（这些是学生提交后才该看到的）
  const rawQuestions = db.prepare(`
    SELECT id, homework_id, question_type, question_text, options, knowledge_point, order_index
    FROM objective_questions WHERE homework_id = ? ORDER BY order_index
  `).all(id)

  return NextResponse.json({ ...hw, questions: rawQuestions, submissions: [] })
}

// PUT: 更新作业（状态、截止时间等）
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const { id } = params
    const body = await req.json()
    const hw = db.prepare('SELECT * FROM objective_homeworks WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!hw || !isOwnedBy(hw as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '作业不存在' }, { status: 404 })
    }

    const updates: string[] = []
    const values: (string | number | null)[] = []

    if (body.status !== undefined) {
      if (!['draft', 'published', 'closed'].includes(body.status)) {
        return NextResponse.json({ error: '无效的状态' }, { status: 400 })
      }
      updates.push('status = ?')
      values.push(body.status)
    }
    if (body.deadline !== undefined) {
      updates.push('deadline = ?')
      values.push(body.deadline || null)
    }
    if (body.published_at !== undefined) {
      updates.push('published_at = ?')
      values.push(body.published_at || null)
    }
    if (body.title !== undefined) {
      updates.push('title = ?')
      values.push(body.title)
    }
    if (body.description !== undefined) {
      updates.push('description = ?')
      values.push(body.description)
    }

    if (updates.length > 0) {
      values.push(id)
      db.prepare(`UPDATE objective_homeworks SET ${updates.join(', ')} WHERE id = ?`).run(...values)
    }

    const updated = db.prepare(`
      SELECT h.*, c.name AS class_name FROM objective_homeworks h
      LEFT JOIN classes c ON c.id = h.class_id WHERE h.id = ?
    `).get(id)
    return NextResponse.json(updated)
  } catch (error: unknown) {
    return apiError(error, '更新作业错误', '更新失败')
  }
}

// DELETE: 删除客观题作业
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const { id } = params
  const hw = db.prepare('SELECT owner_teacher_id FROM objective_homeworks WHERE id = ?').get(id) as { owner_teacher_id?: number | null } | undefined
  if (!hw || !isOwnedBy(hw, scope)) {
    return NextResponse.json({ error: '作业不存在' }, { status: 404 })
  }
  db.prepare('DELETE FROM objective_homeworks WHERE id = ?').run(id)
  return NextResponse.json({ message: '作业已删除' })
}
