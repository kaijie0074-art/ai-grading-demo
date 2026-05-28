// 扫所有 objective_questions / imported_questions 里的 ![图N](/uploads/xxx/img_N.png)，
// 检测实际文件，把扩展名改对
const Database = require('better-sqlite3')
const fs = require('fs')
const path = require('path')
const db = new Database('data/app.db')

let fixed = 0, scanned = 0
const tables = [
  { name: 'objective_questions', fields: ['question_text', 'options', 'explanation'] },
  { name: 'imported_questions', fields: ['question_text', 'options', 'explanation'] },
]

function rewriteText(text) {
  if (!text || typeof text !== 'string' || !text.includes('![')) return { newText: text, changed: false }
  let changed = false
  const newText = text.replace(/(!\[[^\]]*\]\()([^)]+)(\))/g, (full, pre, url, post) => {
    // 只处理项目内 /uploads/.../img_N.{ext}
    const m = url.match(/^(\/uploads\/[^/]+\/images\/img_\d+)\.(\w+)(.*)$/)
    if (!m) return full
    const baseUrl = m[1]
    const requestedExt = m[2].toLowerCase()
    const suffix = m[3]
    const filePath = path.join('public', baseUrl)
    // 候选扩展名顺序
    const candidates = ['png', 'jpeg', 'jpg', 'gif']
    let actualExt = null
    for (const ext of candidates) {
      if (fs.existsSync(filePath + '.' + ext)) { actualExt = ext; break }
    }
    if (actualExt && actualExt !== requestedExt) {
      changed = true
      return pre + baseUrl + '.' + actualExt + suffix + post
    }
    return full
  })
  return { newText, changed }
}

for (const { name, fields } of tables) {
  const rows = db.prepare(`SELECT id, ${fields.join(', ')} FROM ${name}`).all()
  for (const row of rows) {
    scanned++
    const updates = {}
    let rowChanged = false
    for (const f of fields) {
      const { newText, changed } = rewriteText(row[f])
      if (changed) {
        updates[f] = newText
        rowChanged = true
      }
    }
    if (rowChanged) {
      const setClause = Object.keys(updates).map(f => `${f} = ?`).join(', ')
      db.prepare(`UPDATE ${name} SET ${setClause} WHERE id = ?`).run(...Object.values(updates), row.id)
      fixed++
    }
  }
}
console.log(`scanned ${scanned} rows, fixed ${fixed} rows`)
