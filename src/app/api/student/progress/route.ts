import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { getStudentSession } from '@/lib/student-session'

interface SubRow {
  title: string
  total_score: number
  max_score: number
  submitted_at: string
}

// item 13: 学生成长曲线 / 我的进步
// GET —— 该生在本班的客观题作业正确率随时间变化 + 汇总。
// security: 身份只信 student_session（旧版 class_id / student_name 来自 query，可任意伪造读他人成绩曲线）。
export async function GET(req: NextRequest) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })
    const studentId = session.student_id
    const classId = session.class_id

    const rows = (classId != null
      ? db.prepare(
          `SELECT oh.title AS title, os.total_score AS total_score,
                  os.max_score AS max_score, os.submitted_at AS submitted_at
           FROM objective_submissions os
           JOIN objective_homeworks oh ON oh.id = os.homework_id
           WHERE os.student_id = ? AND oh.class_id = ?
           ORDER BY os.submitted_at ASC`,
        ).all(studentId, classId)
      : db.prepare(
          `SELECT oh.title AS title, os.total_score AS total_score,
                  os.max_score AS max_score, os.submitted_at AS submitted_at
           FROM objective_submissions os
           JOIN objective_homeworks oh ON oh.id = os.homework_id
           WHERE os.student_id = ?
           ORDER BY os.submitted_at ASC`,
        ).all(studentId)) as SubRow[]

    const points = rows.map(r => {
      const accuracy = r.max_score > 0 ? Math.round((r.total_score / r.max_score) * 100) : 0
      const d = new Date(r.submitted_at.replace(' ', 'T'))
      const label = Number.isFinite(d.getTime()) ? `${d.getMonth() + 1}/${d.getDate()}` : ''
      return { label, title: r.title, accuracy, score: r.total_score, max: r.max_score }
    })

    const n = points.length
    const avg = n > 0 ? Math.round(points.reduce((s, p) => s + p.accuracy, 0) / n) : 0
    const best = n > 0 ? Math.max(...points.map(p => p.accuracy)) : 0
    // 趋势：后半段均值 − 前半段均值（正数=在进步）
    let trend = 0
    if (n >= 2) {
      const half = Math.max(1, Math.floor(n / 2))
      const firstAvg = points.slice(0, half).reduce((s, p) => s + p.accuracy, 0) / half
      const recent = points.slice(-half)
      const recentAvg = recent.reduce((s, p) => s + p.accuracy, 0) / recent.length
      trend = Math.round(recentAvg - firstAvg)
    }

    return NextResponse.json({
      points,
      stats: { homeworks_done: n, avg_accuracy: avg, best_accuracy: best, trend },
    })
  } catch (error) {
    return apiError(error, '获取成长数据错误', '获取失败')
  }
}
