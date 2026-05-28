import bcrypt from 'bcryptjs'
import crypto from 'crypto'
import { cookies } from 'next/headers'
import type { NextRequest } from 'next/server'
import db from './db'

/**
 * Step 1: 教师端鉴权核心工具
 *
 * - bcrypt 加盐 hash 密码
 * - session token = 32 字节 hex（CSPRNG），存 DB + HttpOnly cookie
 * - middleware 用 getSessionFromRequest 做"存在性+过期"的快速校验（不查 DB），
 *   API route / server component 用 getCurrentUser，查 DB 确认账号仍 active。
 */

export const SESSION_COOKIE = 'teacher_session'
export const SESSION_TTL_DAYS = 7
export const RESET_TOKEN_TTL_HOURS = 1

export interface TeacherUser {
  id: number
  username: string
  email: string | null
  display_name: string | null
  is_admin: boolean
}

interface TeacherRow {
  id: number
  username: string
  email: string | null
  display_name: string | null
  status: string
  is_admin: number
}

interface SessionRow {
  teacher_id: number
  expires_at: string
}

function rowToUser(row: TeacherRow): TeacherUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email,
    display_name: row.display_name,
    is_admin: row.is_admin === 1,
  }
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10)
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash)
}

export function generateToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

// 同一教师最多保留的活跃 session 数。超出时删最旧的——
// 防止 teacher_sessions 表无限增长，也限制旧 token 的留存面。
const MAX_SESSIONS_PER_TEACHER = 10

export function createSession(
  teacherId: number,
  opts?: { userAgent?: string; ip?: string }
): { token: string; expiresAt: Date } {
  const token = generateToken()
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000)
  db.prepare(`
    INSERT INTO teacher_sessions (teacher_id, token, expires_at, user_agent, ip)
    VALUES (?, ?, ?, ?, ?)
  `).run(teacherId, token, expiresAt.toISOString(), opts?.userAgent || null, opts?.ip || null)

  // 顺手清理：① 删除所有已过期 session ② 同一教师只保留最近 N 个
  try {
    db.prepare(`DELETE FROM teacher_sessions WHERE expires_at < ?`).run(new Date().toISOString())
    db.prepare(`
      DELETE FROM teacher_sessions
      WHERE teacher_id = ?
        AND id NOT IN (
          SELECT id FROM teacher_sessions WHERE teacher_id = ? ORDER BY id DESC LIMIT ?
        )
    `).run(teacherId, teacherId, MAX_SESSIONS_PER_TEACHER)
  } catch { /* 清理失败不影响本次登录 */ }

  return { token, expiresAt }
}

export function getSessionFromToken(
  token: string
): { teacher: TeacherUser; expires_at: string } | null {
  if (!token) return null
  const sess = db.prepare(`
    SELECT teacher_id, expires_at FROM teacher_sessions WHERE token = ?
  `).get(token) as SessionRow | undefined
  if (!sess) return null
  if (new Date(sess.expires_at).getTime() < Date.now()) {
    // 过期 session 顺手删掉，避免 cookie 还在但 token 永久无效地残留
    db.prepare(`DELETE FROM teacher_sessions WHERE token = ?`).run(token)
    return null
  }
  const t = db.prepare(`
    SELECT id, username, email, display_name, status, is_admin
    FROM teachers WHERE id = ?
  `).get(sess.teacher_id) as TeacherRow | undefined
  if (!t) return null
  if (t.status !== 'active') return null
  return { teacher: rowToUser(t), expires_at: sess.expires_at }
}

export function deleteSession(token: string): void {
  if (!token) return
  db.prepare(`DELETE FROM teacher_sessions WHERE token = ?`).run(token)
}

/** 用于 server component / API route。需要 await（Next 14 同步、Next 15 异步都兼容）。 */
export async function getCurrentUser(): Promise<TeacherUser | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (!token) return null
  const sess = getSessionFromToken(token)
  return sess?.teacher ?? null
}

/**
 * 用于 middleware。
 * 只看 cookie 是否存在并通过 DB 快速核对过期；middleware 跑在 edge 上，但本项目用 nodejs runtime，
 * 可以查 DB。为了走精确路径，这里读 DB；如果将来 middleware 改 edge，可以改成只信 cookie。
 */
export function getSessionFromRequest(req: NextRequest): { teacher: TeacherUser } | null {
  const token = req.cookies.get(SESSION_COOKIE)?.value
  if (!token) return null
  const sess = getSessionFromToken(token)
  if (!sess) return null
  return { teacher: sess.teacher }
}

export function createPasswordResetToken(teacherId: number): string {
  const token = generateToken()
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_HOURS * 60 * 60 * 1000)
  db.prepare(`
    INSERT INTO password_reset_tokens (teacher_id, token, expires_at, used)
    VALUES (?, ?, ?, 0)
  `).run(teacherId, token, expiresAt.toISOString())
  return token
}

/**
 * 校验并消费 reset token；返回 teacher_id 或 null（无效 / 已用 / 过期）。
 * 原子标记 used=1。
 */
export function consumePasswordResetToken(token: string): number | null {
  if (!token) return null
  const row = db.prepare(`
    SELECT id, teacher_id, expires_at, used FROM password_reset_tokens WHERE token = ?
  `).get(token) as { id: number; teacher_id: number; expires_at: string; used: number } | undefined
  if (!row) return null
  if (row.used === 1) return null
  if (new Date(row.expires_at).getTime() < Date.now()) return null
  db.prepare(`UPDATE password_reset_tokens SET used = 1 WHERE id = ?`).run(row.id)
  return row.teacher_id
}

/** 简单校验工具 */
export const USERNAME_RE = /^[a-zA-Z0-9_-]{3,30}$/
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function isValidUsername(v: unknown): v is string {
  return typeof v === 'string' && USERNAME_RE.test(v)
}
export function isValidPassword(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 8
}
export function isValidEmail(v: unknown): v is string {
  return typeof v === 'string' && EMAIL_RE.test(v)
}

export function countAdmins(): number {
  return (db.prepare(`SELECT COUNT(*) as c FROM teachers WHERE is_admin = 1`).get() as { c: number }).c
}
export function countTeachers(): number {
  return (db.prepare(`SELECT COUNT(*) as c FROM teachers`).get() as { c: number }).c
}
