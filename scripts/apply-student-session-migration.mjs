// 一次性脚本：幂等地应用学生 session 基础设施的 schema 变更并回填 student_id。
// 用法：node scripts/apply-student-session-migration.mjs
// 这里直接对 data/app.db 操作，逻辑与 src/lib/db.ts 中的实现保持一致；
// db.ts 在应用启动时也会再跑一次，本脚本的存在是为了离线/构建外手动应用，并打印统计。

import Database from 'better-sqlite3'
import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const dbPath = path.join(__dirname, '..', 'data', 'app.db')
const db = new Database(dbPath)
db.pragma('foreign_keys = ON')

function tableHasColumn(table, column) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all()
  return cols.some(c => c.name === column)
}
function addColumnIfMissing(table, column, definition) {
  if (!tableHasColumn(table, column)) {
    try { db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`) }
    catch (e) {
      if (!/duplicate column name/i.test(e.message)) throw e
    }
  }
}

// 1) student_sessions
db.exec(`
  CREATE TABLE IF NOT EXISTS student_sessions (
    token TEXT PRIMARY KEY,
    student_id INTEGER NOT NULL,
    class_id INTEGER,
    student_name TEXT,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_student_sessions_student ON student_sessions(student_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_student_sessions_expires ON student_sessions(expires_at)`)

// 2) 列扩展 + 索引
addColumnIfMissing('objective_submissions', 'student_id', 'INTEGER')
addColumnIfMissing('homework_drafts', 'student_id', 'INTEGER')
db.exec(`CREATE INDEX IF NOT EXISTS idx_objective_submissions_student_id ON objective_submissions(student_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_homework_drafts_student_id ON homework_drafts(student_id)`)

// 3) schema_migrations 记录幂等
db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
function runOnce(id, name, fn) {
  const done = db.prepare('SELECT 1 FROM schema_migrations WHERE id = ?').get(id)
  if (done) return false
  fn()
  db.prepare('INSERT INTO schema_migrations (id, name) VALUES (?, ?)').run(id, name)
  return true
}

const subsTotalBefore = db.prepare('SELECT COUNT(*) c FROM objective_submissions').get().c
const draftsTotalBefore = db.prepare('SELECT COUNT(*) c FROM homework_drafts').get().c

runOnce('003_backfill_objective_submissions_student_id', '存量客观题提交回填 student_id', () => {
  db.exec(`
    UPDATE objective_submissions
    SET student_id = (
      SELECT s.id FROM students s
      JOIN objective_homeworks h ON h.id = objective_submissions.homework_id
      WHERE s.name = objective_submissions.student_name
        AND s.class_id = h.class_id
      LIMIT 1
    )
    WHERE student_id IS NULL
  `)
})
runOnce('004_backfill_homework_drafts_student_id', '存量作业草稿回填 student_id', () => {
  db.exec(`
    UPDATE homework_drafts
    SET student_id = (
      SELECT s.id FROM students s
      JOIN objective_homeworks h ON h.id = homework_drafts.homework_id
      WHERE s.name = homework_drafts.student_name
        AND s.class_id = h.class_id
      LIMIT 1
    )
    WHERE student_id IS NULL
  `)
})

const subsBackfilled = db.prepare('SELECT COUNT(*) c FROM objective_submissions WHERE student_id IS NOT NULL').get().c
const subsOrphan = db.prepare('SELECT COUNT(*) c FROM objective_submissions WHERE student_id IS NULL').get().c
const draftsBackfilled = db.prepare('SELECT COUNT(*) c FROM homework_drafts WHERE student_id IS NOT NULL').get().c
const draftsOrphan = db.prepare('SELECT COUNT(*) c FROM homework_drafts WHERE student_id IS NULL').get().c

console.log('=== student session 基础设施迁移完成 ===')
console.log(`objective_submissions: 总 ${subsTotalBefore} 条，已回填 ${subsBackfilled}，未回填（重名/孤儿）${subsOrphan}`)
console.log(`homework_drafts: 总 ${draftsTotalBefore} 条，已回填 ${draftsBackfilled}，未回填（重名/孤儿）${draftsOrphan}`)

db.close()
