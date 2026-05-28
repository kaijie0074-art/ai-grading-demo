import { NextResponse } from 'next/server'
import { getCurrentUser } from './auth'

/**
 * Step 2: 数据隔离 helper
 *
 * 设计思路：
 * - 业务表（classes / students / objective_homeworks / questions / exam_imports /
 *   parent_reports / class_teaching_reports / follow_up_tasks / report_templates）
 *   都有 owner_teacher_id 字段
 * - 教师只能看自己的数据；admin（is_admin=1）可以看全部
 * - SQL 过滤：(? = 1 OR owner_teacher_id = ?) — 第一个参数 isAdmin?1:0，第二个 teacherId
 *   或者：if (isAdmin) skip filter; else add filter
 *
 * 三个 helper 用法：
 * - requireTeacher()：取 teacherId；未登录返回 401 NextResponse
 * - requireOwnerScope()：取 { teacherId, isAdmin }；未登录返回 401（推荐用法，方便 admin 透视）
 * - requireAdmin()：仅 admin 可用，非 admin 返回 403
 */

export interface AuthScope {
  teacherId: number
  isAdmin: boolean
}

/** 拿当前 teacher_id；没登录返回 null */
export async function getCurrentTeacherId(): Promise<number | null> {
  const u = await getCurrentUser()
  return u?.id ?? null
}

/** 拦截器：如果未登录返回 401 NextResponse；返回 teacher_id 让调用方继续用 */
export async function requireTeacher(): Promise<{ teacherId: number } | NextResponse> {
  const u = await getCurrentUser()
  if (!u) return NextResponse.json({ error: '未登录' }, { status: 401 })
  return { teacherId: u.id }
}

/** 拦截器：返回完整 owner scope（含 isAdmin）。未登录返回 401。 */
export async function requireOwnerScope(): Promise<AuthScope | NextResponse> {
  const u = await getCurrentUser()
  if (!u) return NextResponse.json({ error: '未登录' }, { status: 401 })
  return { teacherId: u.id, isAdmin: u.is_admin }
}

/** 拦截器：仅 admin。非 admin 返回 403。 */
export async function requireAdmin(): Promise<AuthScope | NextResponse> {
  const u = await getCurrentUser()
  if (!u) return NextResponse.json({ error: '未登录' }, { status: 401 })
  if (!u.is_admin) return NextResponse.json({ error: '仅管理员可访问' }, { status: 403 })
  return { teacherId: u.id, isAdmin: true }
}

/**
 * 生成 owner 过滤 SQL 片段，例如：
 *   const { sql, params } = ownerFilterClause('AND', 'c.', scope)
 *   query += sql  // " AND (1=1)" 或 " AND c.owner_teacher_id = ?"
 *   args.push(...params)
 *
 * @param prefix 前缀（"AND" 或 "WHERE"）
 * @param tableAlias 表别名前缀，如 'c.' / 'oh.' / ''
 * @param scope AuthScope
 */
export function ownerFilterClause(
  prefix: 'AND' | 'WHERE',
  tableAlias: string,
  scope: AuthScope
): { sql: string; params: unknown[] } {
  if (scope.isAdmin) {
    return { sql: '', params: [] }
  }
  return {
    sql: ` ${prefix} ${tableAlias}owner_teacher_id = ?`,
    params: [scope.teacherId],
  }
}

/**
 * 子资源访问校验：检查 row 的 owner_teacher_id 是否归属当前 scope。
 * - admin 永远通过
 * - 普通 teacher：owner_teacher_id 必须等于 teacherId
 *
 * row 可以是 SELECT 出来的对象，含 owner_teacher_id 字段。
 * 不归属返回 false（调用方自行决定返回 404 还是 403）。
 */
export function isOwnedBy(row: { owner_teacher_id?: number | null } | null | undefined, scope: AuthScope): boolean {
  if (!row) return false
  if (scope.isAdmin) return true
  return row.owner_teacher_id === scope.teacherId
}
