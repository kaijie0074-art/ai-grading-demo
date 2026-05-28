import { NextRequest, NextResponse } from 'next/server'
import { getParentSession } from '@/lib/parent-session'
import { apiError } from '@/lib/api-error'

// item 15: 校验家长会话 token（家长端进入时判断各孩子的会话是否仍有效）。
// GET ?token=xxx → { valid, student? }
export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get('token') || ''
    const session = getParentSession(token)
    if (!session) {
      return NextResponse.json({ valid: false })
    }
    return NextResponse.json({
      valid: true,
      student: {
        student_id: session.student_id,
        class_id: session.class_id,
        student_name: session.student_name,
      },
    })
  } catch (error) {
    return apiError(error, '家长会话校验错误', '校验失败')
  }
}
