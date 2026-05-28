import { NextRequest, NextResponse } from 'next/server'
import { generateWrongAnalysis } from '@/lib/ai'
import db from '@/lib/db'
import { getStudentSession } from '@/lib/student-session'

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

// security: 此前匿名也能通过任意 answer_id 触发分析（IDOR + 写入数据 + 烧 AI 额度）。
// 现在要求 student_session，且 answer_id 必须属于该学生自己的 submission。
export async function POST(req: NextRequest) {
  const session = await getStudentSession(req)
  if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

  const { answer_id } = await req.json().catch(() => ({}))
  const answerId = Number(answer_id)
  if (!Number.isInteger(answerId) || answerId <= 0) {
    return NextResponse.json({ error: '缺少或无效的 answer_id' }, { status: 400 })
  }

  // 归属校验：answer -> submission.student_id 必须等于 session.student_id。
  // 旧版「student_id 为 NULL 时回退 student_name 比对」的兜底已删除，避免重名学生互读。
  const own = db.prepare(`
    SELECT os.student_id FROM objective_answers oa
    JOIN objective_submissions os ON os.id = oa.submission_id
    WHERE oa.id = ?
  `).get(answerId) as { student_id: number | null } | undefined
  if (!own) return NextResponse.json({ error: '错题不存在' }, { status: 404 })
  if (own.student_id == null || own.student_id !== session.student_id) {
    return NextResponse.json({ error: '错题不存在' }, { status: 404 })
  }

  const result = await generateWrongAnalysis(answerId)
  if (!result) {
    return NextResponse.json({ error: '分析生成失败，请重试' }, { status: 500 })
  }

  // 标记为已查看
  db.prepare("UPDATE wrong_question_analyses SET viewed_at = datetime('now', 'localtime') WHERE answer_id = ? AND (viewed_at IS NULL OR viewed_at = '')").run(answerId)

  return NextResponse.json(result)
}
