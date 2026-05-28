import { NextRequest, NextResponse } from 'next/server'
import { verifyParentAccess } from '@/lib/parent-auth'
import { createParentSession } from '@/lib/parent-session'

// POST: 家长验证（班级 + 学生姓名 + 查看码）。校验+限流统一走 verifyParentAccess。
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}))
  const { class_id, student_name, view_code } = body as {
    class_id?: number
    student_name?: string
    view_code?: string
  }

  const r = verifyParentAccess(class_id, student_name, view_code)
  if (!r.ok) {
    return NextResponse.json(
      { error: r.error },
      r.retryAfterSec
        ? { status: r.status, headers: { 'Retry-After': String(r.retryAfterSec) } }
        : { status: r.status },
    )
  }

  // item 15: 验证成功签发 30 天家长会话 token，家长端免重复输码
  const token = createParentSession(r.student.id, r.student.class_id, r.student.name)

  return NextResponse.json({
    student_id: r.student.id,
    student_name: r.student.name,
    class_id: r.student.class_id,
    class_name: r.student.class_name,
    session_token: token,
  })
}
