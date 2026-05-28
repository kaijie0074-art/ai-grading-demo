import crypto from 'crypto'
import db from './db'

/**
 * 家长会话（item 15）：验证查看码成功后发一个 30 天有效的 token，
 * 家长端凭 token 免重复输码；一个家长可绑定多个孩子（每个孩子一条会话）。
 */

export interface ParentSessionStudent {
  student_id: number
  class_id: number
  student_name: string
}

/** 验证成功后创建会话，返回 token。顺手清理过期会话。 */
export function createParentSession(
  studentId: number,
  classId: number,
  studentName: string,
): string {
  try {
    db.prepare(`DELETE FROM parent_sessions WHERE expires_at < datetime('now','localtime')`).run()
  } catch {
    /* 清理失败不阻塞主流程 */
  }
  const token = crypto.randomBytes(24).toString('hex')
  db.prepare(
    `INSERT INTO parent_sessions (token, student_id, class_id, student_name, expires_at)
     VALUES (?, ?, ?, ?, datetime('now','localtime','+30 days'))`,
  ).run(token, studentId, classId, studentName)
  return token
}

/** 校验 token，有效（存在且未过期）则返回学生信息，否则 null。 */
export function getParentSession(token: string | null | undefined): ParentSessionStudent | null {
  if (!token) return null
  const row = db
    .prepare(
      `SELECT student_id, class_id, student_name FROM parent_sessions
       WHERE token = ? AND expires_at >= datetime('now','localtime')`,
    )
    .get(token) as ParentSessionStudent | undefined
  return row || null
}
