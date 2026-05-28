import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { getStudentSession } from '@/lib/student-session'

// item 10: 作业逐题断点保存——服务端草稿（跨设备 / localStorage 被清也能恢复）
// security: 必须有 student_session，学生只能读/写自己的草稿。
// homework_drafts.UNIQUE(homework_id, student_name) 仍存在，但身份从 cookie 取，无视 query/body。

// GET —— 取当前学生在这份作业的草稿
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const hwId = Number(params.id)
    if (!hwId) return NextResponse.json({ error: '参数错误' }, { status: 400 })
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    // 严格按 student_id 取。旧版的 student_name 兜底会让重名学生互相读取草稿——已移除。
    const row = db
      .prepare(
        `SELECT answers_json, current_index, updated_at FROM homework_drafts
         WHERE homework_id = ? AND student_id = ?`,
      )
      .get(hwId, session.student_id) as
      | { answers_json: string; current_index: number; updated_at: string }
      | undefined
    if (!row) return NextResponse.json({ draft: null })
    let answers: Record<string, string> = {}
    try {
      answers = JSON.parse(row.answers_json)
    } catch {
      answers = {}
    }
    return NextResponse.json({
      draft: { answers, current_index: row.current_index, updated_at: row.updated_at },
    })
  } catch (error) {
    return apiError(error, '获取作业草稿错误', '获取失败')
  }
}

// PUT { answers, current_index } —— upsert 草稿
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const hwId = Number(params.id)
    if (!hwId) return NextResponse.json({ error: '参数错误' }, { status: 400 })
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const body = (await req.json().catch(() => ({}))) as {
      answers?: Record<string, unknown>
      current_index?: number
    }
    const answers = body.answers && typeof body.answers === 'object' ? body.answers : {}
    const currentIndex = typeof body.current_index === 'number' ? body.current_index : 0
    // UNIQUE 约束已从 (homework_id, student_name) 迁移到 (homework_id, student_id)，
    // 避免重名学生互相覆盖草稿。ON CONFLICT 同步指向新键。
    db.prepare(
      `INSERT INTO homework_drafts (homework_id, student_id, student_name, answers_json, current_index, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now','localtime'))
       ON CONFLICT(homework_id, student_id)
       DO UPDATE SET answers_json = excluded.answers_json,
                     current_index = excluded.current_index,
                     student_name = excluded.student_name,
                     updated_at = excluded.updated_at`,
    ).run(hwId, session.student_id, session.student_name, JSON.stringify(answers), currentIndex)
    return NextResponse.json({ ok: true })
  } catch (error) {
    return apiError(error, '保存作业草稿错误', '保存失败')
  }
}
