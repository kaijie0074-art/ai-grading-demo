import { timingSafeEqual } from 'crypto'
import type { NextRequest } from 'next/server'
import db from './db'
import { rateLimit, rateLimitPeek } from './rate-limit'
import { getParentSession } from './parent-session'

/**
 * 家长访问校验：班级 + 学生姓名 + 6 位查看码。
 *
 * 统一三处家长入口（verify / learning-archive / 报告）的校验逻辑：
 * - 常数时间比较查看码，避免计时侧信道
 * - 自带限流：同一 班级+姓名 每小时最多 10 次失败尝试，封堵 6 位码（90 万空间）枚举
 * - 只对"失败"计数，成功不计，避免家长正常反复刷新被误封
 */

export interface ParentStudent {
  id: number
  name: string
  class_id: number
  class_name: string
}

export type ParentVerifyResult =
  | { ok: true; student: ParentStudent }
  | { ok: false; status: number; error: string; retryAfterSec?: number }

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8')
  const bb = Buffer.from(b, 'utf8')
  if (ba.length !== bb.length) return false
  return timingSafeEqual(ba, bb)
}

export function verifyParentAccess(
  classId: number | string | null | undefined,
  studentName: string | null | undefined,
  viewCode: string | null | undefined,
): ParentVerifyResult {
  if (!classId || !studentName || !viewCode) {
    return { ok: false, status: 400, error: '请填写完整信息' }
  }

  const rlKey = `parent-verify:${classId}:${studentName}`
  const peek = rateLimitPeek(rlKey, 10, 60 * 60 * 1000)
  if (!peek.allowed) {
    return { ok: false, status: 429, error: '尝试过于频繁，请稍后再试', retryAfterSec: peek.retryAfterSec }
  }

  const row = db.prepare(`
    SELECT s.id, s.name, s.class_id, s.parent_view_code, c.name AS class_name
    FROM students s
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE s.class_id = ? AND s.name = ?
  `).get(Number(classId), String(studentName)) as Record<string, unknown> | undefined

  if (!row) {
    rateLimit(rlKey, 10, 60 * 60 * 1000) // 记一次失败：枚举学生名也算攻击
    return { ok: false, status: 404, error: '未找到该学生，请检查班级和姓名' }
  }

  if (!safeEqual(String(row.parent_view_code ?? ''), String(viewCode))) {
    rateLimit(rlKey, 10, 60 * 60 * 1000)
    return { ok: false, status: 403, error: '查看码错误' }
  }

  return {
    ok: true,
    student: {
      id: row.id as number,
      name: row.name as string,
      class_id: row.class_id as number,
      class_name: (row.class_name as string) ?? '',
    },
  }
}

/**
 * 家长接口统一鉴权（Wave2-A2 IDOR 修复）：
 *
 * 优先使用 `parent_session` token —— 服务端从 session 还原 student_id / class_id / student_name，
 * 不信 query/body 里传过来的 class_id/student_name，杜绝跨绑定 IDOR。
 *
 * 兜底走 view_code 模式（兼容旧客户端 / 短期过渡），但加 rateLimit 防枚举（与
 * verifyParentAccess 同表）。
 *
 * token 取值：先看 query `?token=`，再看 body `{ token }`。
 * view_code 取值：query / body 里 class_id + student_name + view_code 三件套。
 */
export interface ParentRequestInput {
  /** ?token= 或 body.token */
  token?: string | null
  /** body 传的字段（GET 走 query 即可不传 body） */
  body?: {
    token?: unknown
    class_id?: unknown
    student_name?: unknown
    view_code?: unknown
  }
}

export type ResolveParentResult =
  | { ok: true; student: ParentStudent; via: 'session' | 'view_code' }
  | { ok: false; status: number; error: string; retryAfterSec?: number }

/**
 * 从 request 中按 token > view_code 顺序拿到家长绑定的学生。
 *
 * GET / DELETE 用法：`resolveParentStudent(req)`（自动从 query 取 token / view_code）
 * POST 用法：`resolveParentStudent(req, { body })`（body 是 await req.json() 后的对象）
 */
export function resolveParentStudent(
  req: NextRequest,
  input?: ParentRequestInput,
): ResolveParentResult {
  const url = req.nextUrl
  // 1) 优先 token：query > body
  const tokenRaw =
    input?.token ??
    url.searchParams.get('token') ??
    (typeof input?.body?.token === 'string' ? (input.body.token as string) : null)
  const token = typeof tokenRaw === 'string' && tokenRaw ? tokenRaw : null

  if (token) {
    const sess = getParentSession(token)
    if (!sess) {
      // token 显式传了但无效（过期 / 伪造）→ 401，不要悄悄回退到 view_code 路径
      return { ok: false, status: 401, error: '会话已过期，请重新验证查看码' }
    }
    // 用 session 里的 student_id 反查一遍 class_name 与 owner，保持返回结构与 verifyParentAccess 一致
    const row = db
      .prepare(
        `SELECT s.id, s.name, s.class_id, c.name AS class_name
         FROM students s LEFT JOIN classes c ON c.id = s.class_id
         WHERE s.id = ?`,
      )
      .get(sess.student_id) as Record<string, unknown> | undefined
    if (!row) return { ok: false, status: 404, error: '该学生不存在或已被删除' }
    return {
      ok: true,
      via: 'session',
      student: {
        id: row.id as number,
        name: row.name as string,
        class_id: row.class_id as number,
        class_name: (row.class_name as string) ?? '',
      },
    }
  }

  // 2) 兜底 view_code 路径（旧客户端兼容）：query > body
  const classId =
    url.searchParams.get('class_id') ??
    (input?.body?.class_id !== undefined ? String(input.body.class_id) : null)
  const studentName =
    url.searchParams.get('student_name') ??
    (typeof input?.body?.student_name === 'string' ? (input.body.student_name as string) : null)
  const viewCode =
    url.searchParams.get('view_code') ??
    (typeof input?.body?.view_code === 'string' ? (input.body.view_code as string) : null)

  const r = verifyParentAccess(classId, studentName, viewCode)
  if (!r.ok) return r
  return { ok: true, via: 'view_code', student: r.student }
}
