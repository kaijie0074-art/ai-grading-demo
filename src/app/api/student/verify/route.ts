import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { rateLimit, rateLimitReset } from '@/lib/rate-limit'
import {
  signStudentSession,
  STUDENT_SESSION_COOKIE,
  STUDENT_SESSION_TTL_DAYS,
} from '@/lib/student-session'

interface StudentRow {
  id: number
  name: string
  class_id: number | null
  login_pin: string
}

// item 9: 学生 PIN 登录校验
// POST { classId, studentId, pin } —— 校验该学生的 4 位登录 PIN（公开访问，带限流防枚举）。
// security: 验证通过后签发 student_session cookie，作为后续学生端 API 的受信身份来源。
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      classId?: number
      studentId?: number
      pin?: string
    }
    const classId = Number(body.classId)
    const studentId = Number(body.studentId)
    const pin = typeof body.pin === 'string' ? body.pin.trim() : ''
    if (!classId || !studentId || !pin) {
      return NextResponse.json({ error: '请选择班级、姓名并输入 PIN' }, { status: 400 })
    }

    // 限流：同一学生 1 小时最多 10 次（登录成功后清零，等效只对失败计数），封堵 PIN 枚举
    const rlKey = `student-login:${classId}:${studentId}`
    const rl = rateLimit(rlKey, 10, 60 * 60 * 1000)
    if (!rl.allowed) {
      return NextResponse.json({ error: '尝试过于频繁，请 1 小时后再试' }, { status: 429 })
    }

    const student = db
      .prepare(`SELECT id, name, class_id, login_pin FROM students WHERE id = ? AND archived = 0`)
      .get(studentId) as StudentRow | undefined
    if (!student || student.class_id !== classId) {
      return NextResponse.json({ error: '学生不存在' }, { status: 404 })
    }
    if (!student.login_pin || student.login_pin !== pin) {
      return NextResponse.json({ error: 'PIN 不正确，请向老师确认' }, { status: 401 })
    }

    rateLimitReset(rlKey)

    // 签发学生会话 token，写入 httpOnly cookie。30 天有效。
    const token = signStudentSession(student.id, student.name, student.class_id)
    const store = await cookies()
    store.set(STUDENT_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      // 生产走 HTTPS 必须 Secure；本地 dev 走 http 时关闭，否则浏览器会拒收
      secure: process.env.NODE_ENV === 'production',
      maxAge: STUDENT_SESSION_TTL_DAYS * 24 * 60 * 60,
    })

    return NextResponse.json({
      ok: true,
      student: { id: student.id, name: student.name },
    })
  } catch (error) {
    return apiError(error, '学生登录校验错误', '登录失败')
  }
}
