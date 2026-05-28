import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'

// POST: 保存AI生成的诊断摘要
export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const body = await req.json()
  const { studentId, parentSummary, teacherSuggestion, priorityKnowledgePoints, nextActions } = body as {
    studentId: number
    parentSummary?: string
    teacherSuggestion?: string
    priorityKnowledgePoints?: string[]
    nextActions?: string[]
  }

  if (!studentId) {
    return NextResponse.json({ error: '缺少学生ID' }, { status: 400 })
  }

  // 验证学生存在且归属当前教师
  const student = db.prepare('SELECT id, owner_teacher_id FROM students WHERE id = ?').get(studentId) as { id: number; owner_teacher_id?: number | null } | undefined
  if (!student || !isOwnedBy(student, scope)) {
    return NextResponse.json({ error: '未找到该学生' }, { status: 404 })
  }

  // 检查是否已有记录
  const existing = db.prepare('SELECT id FROM student_ai_profiles WHERE student_id = ?').get(studentId) as { id: number } | undefined

  if (existing) {
    db.prepare(`
      UPDATE student_ai_profiles
      SET parent_summary = ?, teacher_suggestion = ?, priority_knowledge_points = ?, next_actions = ?, generated_at = datetime('now', 'localtime')
      WHERE student_id = ?
    `).run(
      parentSummary || '',
      teacherSuggestion || '',
      JSON.stringify(priorityKnowledgePoints || []),
      JSON.stringify(nextActions || []),
      studentId
    )
  } else {
    db.prepare(`
      INSERT INTO student_ai_profiles (student_id, parent_summary, teacher_suggestion, priority_knowledge_points, next_actions)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      studentId,
      parentSummary || '',
      teacherSuggestion || '',
      JSON.stringify(priorityKnowledgePoints || []),
      JSON.stringify(nextActions || [])
    )
  }

  const saved = db.prepare('SELECT * FROM student_ai_profiles WHERE student_id = ?').get(studentId)
  return NextResponse.json(saved)
}
