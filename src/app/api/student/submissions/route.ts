import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getStudentSession } from '@/lib/student-session'

// GET: 学生端获取自己的提交记录
// security: 身份只信 student_session（旧版 student_name 来自 query 可随意伪造读他人提交）。
export async function GET(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const classId = req.nextUrl.searchParams.get('class_id')

  let sql = `
    SELECT s.id, s.homework_id, s.student_name, s.total_score, s.max_score, s.submitted_at,
      h.title AS homework_title, h.subject, h.deadline,
      (SELECT COUNT(*) FROM objective_answers a WHERE a.submission_id = s.id AND a.is_correct = 1) AS correct_count,
      (SELECT COUNT(*) FROM objective_answers a WHERE a.submission_id = s.id) AS total_count
    FROM objective_submissions s
    LEFT JOIN objective_homeworks h ON h.id = s.homework_id
    WHERE s.student_id = ?
  `
  const params: (string | number)[] = [session.student_id]

  if (classId) {
    sql += ' AND h.class_id = ?'
    params.push(classId)
  }

  sql += ' ORDER BY s.submitted_at DESC'

  const rows = db.prepare(sql).all(...params)
  return NextResponse.json(rows)
}
