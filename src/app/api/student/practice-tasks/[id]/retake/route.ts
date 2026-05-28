import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getStudentSession } from '@/lib/student-session'

/**
 * 失败后重练：重置 progress 回 in_progress（current_index=0），允许学生重新做练习 + 终测。
 * 历史 attempts 保留（教师还能看每次尝试）。
 * security: 身份只信 student_session（旧版 class_id / student_name 来自 body 可任意伪造代他人重置）。
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const progress = db.prepare(`
      SELECT id, status FROM practice_task_progress
      WHERE task_id = ? AND student_id = ?
    `).get(params.id, session.student_id) as { id: number; status: string } | undefined
    if (!progress) return NextResponse.json({ error: '你不在这次练习的派发名单里' }, { status: 403 })
    if (progress.status !== 'failed_final') {
      return NextResponse.json({ error: '只有终测未通过才能重练' }, { status: 400 })
    }

    db.prepare(`
      UPDATE practice_task_progress
      SET status = 'in_progress', current_index = 0, completed_at = NULL,
          finaltest_score = NULL, finaltest_passed = 0,
          finaltest_items_json = NULL,
          updated_at = datetime('now','localtime')
      WHERE id = ?
    `).run(progress.id)

    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '重置失败' }, { status: 500 })
  }
}
