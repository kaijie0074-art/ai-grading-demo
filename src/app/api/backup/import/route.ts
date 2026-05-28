import { NextResponse } from 'next/server'
import db, { OWNED_TABLES } from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// 进程内互斥：整库导入会清空+覆盖，绝不能两个导入并发跑
let importRunning = false

/**
 * 数据导入 API
 * POST /api/backup/import
 *
 * 从 JSON 备份文件恢复所有业务表数据。
 * 与 /api/backup/export 配套：先清空所有目标表，再按备份文件覆盖。
 *
 * 鉴权：会清空并覆盖整库，仅限 admin。
 *
 * 兼容性：
 *   - 自动对齐每张表当前的列结构，备份中多余字段会被忽略，缺失字段保留默认值
 *   - 旧版 v1.0/v2.0 备份（只包含 6 张表）也能导入，未覆盖的表保留原状（用户可自行选择是否清空）
 */

// 按外键依赖顺序排列：导入时父表在前，删除时反向；
// 删除/插入都在 foreign_keys = OFF 包裹下进行，所以顺序仅影响可读性，不影响正确性。
const TABLES = [
  'classes',
  'students',
  'questions',
  'grading_records',
  'review_packages',
  // homeworks / homework_submissions 是旧版单题作业系统遗留表，已退役，不再纳入备份恢复
  'parent_reports',
  'report_templates',
  'objective_homeworks',
  'objective_questions',
  'objective_submissions',
  'objective_answers',
  'objective_review_packages',
  'wrong_question_analyses',
  'practice_questions',
  'practice_attempts',
  'class_teaching_reports',
  'follow_up_tasks',
  'student_notes',
  'student_ai_profiles',
  'error_reason_tags',
  'exam_imports',
  'imported_questions',
  'generated_similar_questions',
] as const

interface BackupData {
  version?: string
  tables?: Record<string, Record<string, unknown>[]>
}

export async function POST(request: Request) {
  const scope = await requireAdmin()
  if (scope instanceof NextResponse) return scope

  if (importRunning) {
    return NextResponse.json({ error: '已有导入任务进行中，请稍后再试' }, { status: 409 })
  }
  importRunning = true
  try {
    const body: BackupData = await request.json()

    if (!body.tables || typeof body.tables !== 'object') {
      return NextResponse.json({ error: '无效的备份文件格式' }, { status: 400 })
    }

    const incomingTables = body.tables
    const counts: Record<string, number> = {}

    // 缓存每张表的当前列结构，用于动态对齐 INSERT 字段
    const tableColumns: Record<string, string[]> = {}
    for (const t of TABLES) {
      const cols = db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]
      tableColumns[t] = cols.map(c => c.name)
    }

    // 导入期间临时关闭外键约束：避免父子表插入顺序问题，
    // 由于 backup 来源是同一个 schema 的 export，外键完整性本身已经一致。
    const importTransaction = db.transaction(() => {
      db.pragma('foreign_keys = OFF')
      try {
        // 反向清空（子表在前）
        for (let i = TABLES.length - 1; i >= 0; i--) {
          const t = TABLES[i]
          if (incomingTables[t] !== undefined) {
            db.prepare(`DELETE FROM ${t}`).run()
          }
        }

        // 正向插入
        for (const t of TABLES) {
          const rows = incomingTables[t]
          if (!Array.isArray(rows) || rows.length === 0) {
            counts[t] = 0
            continue
          }
          const validCols = tableColumns[t]
          const validColsSet = new Set(validCols)

          // 取第一行确定该备份提供的列集合，并交集当前 schema 列
          const incomingCols = Object.keys(rows[0]).filter(c => validColsSet.has(c))
          if (incomingCols.length === 0) {
            counts[t] = 0
            continue
          }
          const placeholders = incomingCols.map(() => '?').join(', ')
          const colList = incomingCols.map(c => `"${c}"`).join(', ')
          const stmt = db.prepare(`INSERT INTO ${t} (${colList}) VALUES (${placeholders})`)

          let n = 0
          for (const row of rows) {
            const values = incomingCols.map(c => row[c] ?? null)
            stmt.run(...values)
            n++
          }
          counts[t] = n
        }
      } finally {
        db.pragma('foreign_keys = ON')
      }
    })

    importTransaction()

    // owner_teacher_id 修复：备份不含 teachers 表，恢复后业务行的 owner 可能指向
    // 已不存在的教师 → 数据对所有人不可见。把这类孤儿行归到执行本次导入的 admin。
    let repairedOwnerRows = 0
    for (const t of OWNED_TABLES) {
      if (incomingTables[t] === undefined) continue
      try {
        const r = db.prepare(
          `UPDATE ${t} SET owner_teacher_id = ? WHERE owner_teacher_id IS NOT NULL AND owner_teacher_id NOT IN (SELECT id FROM teachers)`,
        ).run(scope.teacherId)
        repairedOwnerRows += r.changes
      } catch { /* 表不存在或无 owner_teacher_id 列，跳过 */ }
    }

    return NextResponse.json({
      message: '导入成功',
      version: body.version || 'unknown',
      counts,
      repaired_owner_rows: repairedOwnerRows,
    })
  } catch (error: unknown) {
    return apiError(error, '导入数据错误', '导入失败')
  } finally {
    importRunning = false
  }
}
