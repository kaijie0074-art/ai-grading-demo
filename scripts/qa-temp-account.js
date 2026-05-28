// 临时 QA 测试账号管理。用法：
//   node scripts/qa-temp-account.js create   建一个临时管理员账号
//   node scripts/qa-temp-account.js delete   删除它
const Database = require('better-sqlite3')
const bcrypt = require('bcryptjs')
const db = new Database('data/app.db')

const USERNAME = 'qa_temp_admin'
const PASSWORD = 'QaSweep_2026x'
const action = process.argv[2]

if (action === 'create') {
  db.prepare('DELETE FROM teachers WHERE username = ?').run(USERNAME)
  const hash = bcrypt.hashSync(PASSWORD, 10)
  db.prepare(
    "INSERT INTO teachers (username, password_hash, display_name, status, is_admin) VALUES (?, ?, ?, 'active', 1)",
  ).run(USERNAME, hash, 'QA 临时测试')
  console.log(`已创建临时管理员账号：${USERNAME} / ${PASSWORD}`)
} else if (action === 'delete') {
  const t = db.prepare('SELECT id FROM teachers WHERE username = ?').get(USERNAME)
  if (t) {
    db.prepare('DELETE FROM teacher_sessions WHERE teacher_id = ?').run(t.id)
    db.prepare('DELETE FROM teachers WHERE id = ?').run(t.id)
    console.log(`已删除临时账号 ${USERNAME}（及其会话）`)
  } else {
    console.log('临时账号不存在，无需删除')
  }
} else {
  console.log('用法: node scripts/qa-temp-account.js create|delete')
}
db.close()
