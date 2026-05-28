import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { resolveParentStudent } from '@/lib/parent-auth'

// item 18: 家长侧读取老师推送的「正向时刻」
// 鉴权（Wave2-A2）：?token= 家长会话；兜底 ?class_id=&student_name=&view_code=
export async function GET(req: NextRequest) {
  try {
    const r = resolveParentStudent(req)
    if (!r.ok) {
      return NextResponse.json(
        { error: r.error },
        r.retryAfterSec
          ? { status: r.status, headers: { 'Retry-After': String(r.retryAfterSec) } }
          : { status: r.status },
      )
    }

    const moments = db
      .prepare(
        `SELECT id, sender_name, content, created_at
         FROM family_messages
         WHERE student_id = ? AND kind = 'positive_moment'
         ORDER BY id DESC
         LIMIT 20`,
      )
      .all(r.student.id)

    return NextResponse.json({ moments })
  } catch (error) {
    return apiError(error, '获取正向时刻错误', '获取失败')
  }
}
