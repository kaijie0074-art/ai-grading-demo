import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

/** 校验 studentId 归属当前 scope；通过返回 null，否则返回应直接下发的响应 */
function ensureStudentOwned(studentId: number, scope: { teacherId: number; isAdmin: boolean }): NextResponse | null {
  const student = db.prepare('SELECT owner_teacher_id FROM students WHERE id = ?').get(studentId) as { owner_teacher_id?: number | null } | undefined
  if (!student || !isOwnedBy(student, scope)) {
    return NextResponse.json({ error: '未找到该学生' }, { status: 404 })
  }
  return null
}

// GET: 获取教师备注列表
export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const studentId = req.nextUrl.searchParams.get('studentId')

  if (!studentId) {
    return NextResponse.json({ error: '缺少学生ID' }, { status: 400 })
  }

  const ownerErr = ensureStudentOwned(Number(studentId), scope)
  if (ownerErr) return ownerErr

  const notes = db.prepare(`
    SELECT id, student_id, content, created_at
    FROM student_notes
    WHERE student_id = ?
    ORDER BY created_at DESC
  `).all(Number(studentId))

  return NextResponse.json(notes)
}

// POST: 添加教师备注
export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const body = await req.json()
  const { studentId, content } = body as { studentId: number; content: string }

  if (!studentId || !content?.trim()) {
    return NextResponse.json({ error: '缺少必要参数' }, { status: 400 })
  }

  // 验证学生存在且归属当前教师
  const ownerErr = ensureStudentOwned(studentId, scope)
  if (ownerErr) return ownerErr

  const result = db.prepare(`
    INSERT INTO student_notes (student_id, content) VALUES (?, ?)
  `).run(studentId, content.trim())

  const note = db.prepare('SELECT * FROM student_notes WHERE id = ?').get(result.lastInsertRowid)
  return NextResponse.json(note)
}
