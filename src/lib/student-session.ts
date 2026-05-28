import crypto from 'crypto'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import db from './db'

/**
 * 学生会话（安全修复）：
 * 此前学生端 API 没有 session，全靠 body 里的 student_name 自证身份——任何人都能伪造 student_name
 * 提交作业、读他人错题/提交结果。这里补一套 30 天有效的 cookie token：
 * - PIN 登录成功后签发 token，写入 student_sessions，下发到 httpOnly cookie
 * - API 路由用 getStudentSession() 取身份，requireStudentSession() 没 session 直接抛 401
 *
 * 仿 parent-session.ts 的写法，但 expires_at 用 epoch ms（更便于和 Date.now() 直接比较）。
 */

export const STUDENT_SESSION_COOKIE = 'student_session'
const STUDENT_SESSION_TTL_DAYS = 30
const STUDENT_SESSION_TTL_MS = STUDENT_SESSION_TTL_DAYS * 24 * 60 * 60 * 1000

export interface StudentSession {
  student_id: number
  student_name: string
  class_id: number | null
}

/**
 * 签发学生会话，写库并返回 token。
 * - 顺手清理已过期记录；
 * - 单端登录：同一 student_id 之前未过期的 session 全部 revoke，再插新行。
 *   场景里学生只用一台设备，旧 token 留 30 天会累积成长尾脏数据。
 */
export function signStudentSession(
  studentId: number,
  studentName: string,
  classId: number | null,
): string {
  try {
    db.prepare(`DELETE FROM student_sessions WHERE expires_at < ?`).run(Date.now())
  } catch {
    /* 清理失败不阻塞主流程 */
  }
  // 单端登录：把同一学生的旧 session 全部清掉，再发新 token
  try {
    db.prepare(`DELETE FROM student_sessions WHERE student_id = ?`).run(studentId)
  } catch {
    /* 清理失败不阻塞主流程 */
  }
  const token = crypto.randomUUID()
  const now = Date.now()
  db.prepare(
    `INSERT INTO student_sessions (token, student_id, class_id, student_name, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(token, studentId, classId, studentName, now, now + STUDENT_SESSION_TTL_MS)
  return token
}

/**
 * 取当前学生会话：兼容 server component（无参，从 next/headers cookies()）和 API route
 * （传入 NextRequest/Request，从 request.cookies 读取）。
 */
export async function getStudentSession(
  req?: NextRequest | Request,
): Promise<StudentSession | null> {
  let token: string | null | undefined
  if (req && 'cookies' in req && typeof (req as NextRequest).cookies?.get === 'function') {
    token = (req as NextRequest).cookies.get(STUDENT_SESSION_COOKIE)?.value
  } else if (req && typeof (req as Request).headers?.get === 'function') {
    // 标准 Request：从 Cookie header 解析
    const cookieHeader = (req as Request).headers.get('cookie') || ''
    const m = cookieHeader.match(new RegExp(`(?:^|;\\s*)${STUDENT_SESSION_COOKIE}=([^;]+)`))
    token = m?.[1]
  } else {
    const store = await cookies()
    token = store.get(STUDENT_SESSION_COOKIE)?.value
  }
  if (!token) return null

  const row = db
    .prepare(
      `SELECT student_id, class_id, student_name, expires_at
       FROM student_sessions WHERE token = ?`,
    )
    .get(token) as
    | { student_id: number; class_id: number | null; student_name: string; expires_at: number }
    | undefined

  if (!row) return null
  if (row.expires_at < Date.now()) {
    try { db.prepare(`DELETE FROM student_sessions WHERE token = ?`).run(token) } catch { /* ignore */ }
    return null
  }
  return {
    student_id: row.student_id,
    class_id: row.class_id,
    student_name: row.student_name,
  }
}

/** 抛 401 的语法糖：调用方用 if (session instanceof Response) return session 提前返回。 */
export async function requireStudentSession(
  req?: NextRequest | Request,
): Promise<StudentSession | Response> {
  const s = await getStudentSession(req)
  if (!s) {
    return new Response(JSON.stringify({ error: '请先登录' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  return s
}

/** 退出登录用：删除当前 token 对应的会话记录。 */
export function revokeStudentSession(token: string | null | undefined): void {
  if (!token) return
  try { db.prepare(`DELETE FROM student_sessions WHERE token = ?`).run(token) } catch { /* ignore */ }
}

export { STUDENT_SESSION_TTL_DAYS }
