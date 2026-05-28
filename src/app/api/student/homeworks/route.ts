import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getStudentSession } from '@/lib/student-session'

// GET: 学生端获取已发布作业列表（按本人所在班级筛选）
// security: 身份只信 student_session；旧版 class_id 来自 query 可被任意学生用来探测其他班作业（即使无个人数据，也属信息泄露）。
export async function GET(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const classId = session.class_id
  if (classId == null) {
    return NextResponse.json({ error: '当前账号未关联班级' }, { status: 400 })
  }

  const rows = db.prepare(`
    SELECT h.id, h.title, h.subject, h.description, h.status, h.deadline, h.created_at,
      c.name AS class_name,
      (SELECT COUNT(*) FROM objective_questions q WHERE q.homework_id = h.id) AS question_count,
      (SELECT SUM(q.score) FROM objective_questions q WHERE q.homework_id = h.id) AS total_score
    FROM objective_homeworks h
    LEFT JOIN classes c ON c.id = h.class_id
    WHERE h.class_id = ? AND h.status = 'published'
    ORDER BY h.created_at DESC
  `).all(classId)

  return NextResponse.json(rows)
}
