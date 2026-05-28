import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// GET: 获取已保存的AI诊断摘要
export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const studentId = req.nextUrl.searchParams.get('studentId')

  if (!studentId) {
    return NextResponse.json({ error: '缺少学生ID' }, { status: 400 })
  }

  const student = db.prepare('SELECT owner_teacher_id FROM students WHERE id = ?').get(Number(studentId)) as { owner_teacher_id?: number | null } | undefined
  if (!student || !isOwnedBy(student, scope)) {
    return NextResponse.json({ error: '未找到该学生' }, { status: 404 })
  }

  const profile = db.prepare(`
    SELECT * FROM student_ai_profiles WHERE student_id = ?
  `).get(Number(studentId))

  if (!profile) {
    return NextResponse.json(null)
  }

  return NextResponse.json(profile)
}
