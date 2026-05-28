import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// DELETE: 删除教师备注
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const noteId = Number(params.id)

  if (!noteId) {
    return NextResponse.json({ error: '无效的备注ID' }, { status: 400 })
  }

  // 经 student_notes → students 链校验备注归属
  const note = db.prepare(`
    SELECT n.id, s.owner_teacher_id
    FROM student_notes n
    JOIN students s ON s.id = n.student_id
    WHERE n.id = ?
  `).get(noteId) as { id: number; owner_teacher_id?: number | null } | undefined
  if (!note || !isOwnedBy(note, scope)) {
    return NextResponse.json({ error: '备注不存在' }, { status: 404 })
  }

  db.prepare('DELETE FROM student_notes WHERE id = ?').run(noteId)
  return NextResponse.json({ success: true })
}
