// item 2: 教师端站内通知
//
// 系统在关键事件发生时（学生交作业、家长留言/反馈、练习达标等）给归属教师
// 写一条 notifications 行；教师端顶栏铃铛轮询未读数并展示列表。
//
// 设计要点：
// - createNotification 失败只记日志、不抛错——通知是旁路，不能拖垮主流程。
// - createNotificationOnce 做去重：同一 (teacher,type,related) 未读时不重复插入，
//   避免同一份待办（如某次提交待批改）刷出一堆通知。

import db from './db'
import { logger } from './logger'

export interface NewNotification {
  teacherId: number
  type: string
  title: string
  body?: string
  link?: string
  relatedType?: string
  relatedId?: number
}

export interface NotificationRow {
  id: number
  teacher_id: number
  type: string
  title: string
  body: string
  link: string
  related_type: string
  related_id: number | null
  read_at: string | null
  created_at: string
}

export function createNotification(n: NewNotification): void {
  try {
    db.prepare(
      `INSERT INTO notifications (teacher_id, type, title, body, link, related_type, related_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(n.teacherId, n.type, n.title, n.body || '', n.link || '', n.relatedType || '', n.relatedId ?? null)
  } catch (e) {
    logger.error('[notifications] 创建失败：', e instanceof Error ? e.message : e)
  }
}

/** 去重创建：同 teacher+type+related 且仍未读时跳过，避免重复刷屏。 */
export function createNotificationOnce(n: NewNotification): void {
  try {
    const exists = db
      .prepare(
        `SELECT 1 FROM notifications
         WHERE teacher_id = ? AND type = ? AND related_type = ? AND related_id IS ? AND read_at IS NULL`
      )
      .get(n.teacherId, n.type, n.relatedType || '', n.relatedId ?? null)
    if (exists) return
    createNotification(n)
  } catch (e) {
    logger.error('[notifications] 去重创建失败：', e instanceof Error ? e.message : e)
  }
}

/**
 * 计数型通知：若已存在未读的同类通知则原地更新（标题/正文/链接/时间），否则新建。
 * 用于"N 名学生已提交作业"这类会反复发生、只需展示最新汇总的通知，避免刷屏。
 */
export function upsertNotification(n: NewNotification): void {
  try {
    const existing = db
      .prepare(
        `SELECT id FROM notifications
         WHERE teacher_id = ? AND type = ? AND related_type = ? AND related_id IS ? AND read_at IS NULL`
      )
      .get(n.teacherId, n.type, n.relatedType || '', n.relatedId ?? null) as { id: number } | undefined
    if (existing) {
      db.prepare(
        `UPDATE notifications SET title = ?, body = ?, link = ?, created_at = datetime('now','localtime') WHERE id = ?`
      ).run(n.title, n.body || '', n.link || '', existing.id)
    } else {
      createNotification(n)
    }
  } catch (e) {
    logger.error('[notifications] upsert 失败：', e instanceof Error ? e.message : e)
  }
}

export function listNotifications(teacherId: number, limit = 30): NotificationRow[] {
  return db
    .prepare(`SELECT * FROM notifications WHERE teacher_id = ? ORDER BY id DESC LIMIT ?`)
    .all(teacherId, limit) as NotificationRow[]
}

export function unreadCount(teacherId: number): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS c FROM notifications WHERE teacher_id = ? AND read_at IS NULL`)
    .get(teacherId) as { c: number }
  return row.c
}

export function markRead(teacherId: number, id: number): void {
  db.prepare(`UPDATE notifications SET read_at = datetime('now','localtime') WHERE id = ? AND teacher_id = ?`).run(
    id,
    teacherId
  )
}

export function markAllRead(teacherId: number): void {
  db.prepare(
    `UPDATE notifications SET read_at = datetime('now','localtime') WHERE teacher_id = ? AND read_at IS NULL`
  ).run(teacherId)
}
