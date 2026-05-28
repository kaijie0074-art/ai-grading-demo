// 一次性维护脚本：清掉存量数据里残留的 LaTeX 行内 / 行间定界符 \( \) \[ \]。
// 背景：vision 转写曾漏剥这些定界符（已在 src/lib/vision.ts latexToReadable 修复），
// 导致「\( a \)」被原样存进库（典型：lesson_preps.items_json）。
//
// ⚠️ JSON 感知：像 items_json 这种存的是 JSON 文本的列，必须「解析 → 改值 → 重新序列化」，
//    绝不能直接对 JSON 文本套正则——那会把 JSON 转义里的反斜杠剥坏。
//
// 幂等、可重复运行。用法：node scripts/fix-latex-delimiters.js
const Database = require('better-sqlite3')
const db = new Database('data/app.db')

// 与 src/lib/vision.ts latexToReadable 的定界符剥离逻辑保持一致
function stripLatexDelimiters(s) {
  if (typeof s !== 'string') return s
  return s.replace(/\\[(\[][ \t]*/g, '').replace(/[ \t]*\\[)\]]/g, '')
}

// 递归处理已解析的 JSON 结构里的所有字符串值
function deepStrip(node) {
  if (typeof node === 'string') return stripLatexDelimiters(node)
  if (Array.isArray(node)) return node.map(deepStrip)
  if (node && typeof node === 'object') {
    const out = {}
    for (const k of Object.keys(node)) out[k] = deepStrip(node[k])
    return out
  }
  return node
}

// 处理单个列值：是 JSON 就解析后深度处理，否则按纯文本处理
function repairValue(val) {
  if (typeof val !== 'string') return val
  if (!val.includes('\\(') && !val.includes('\\[')) return val
  const trimmed = val.trim()
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.stringify(deepStrip(JSON.parse(val)))
    } catch {
      // 解析不了的当纯文本兜底（理论上不该发生）
      return stripLatexDelimiters(val)
    }
  }
  return stripLatexDelimiters(val)
}

const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
  .all()
  .map((r) => r.name)

let scannedRows = 0
let fixedRows = 0
let fixedCells = 0

for (const table of tables) {
  const cols = db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .filter((c) => /TEXT|CHAR|CLOB|JSON|^$/i.test(c.type || ''))
    .map((c) => c.name)
  if (cols.length === 0) continue

  const rows = db.prepare(`SELECT rowid AS _rid, ${cols.join(', ')} FROM ${table}`).all()
  for (const row of rows) {
    scannedRows++
    const updates = {}
    for (const col of cols) {
      const next = repairValue(row[col])
      if (next !== row[col]) {
        updates[col] = next
        fixedCells++
      }
    }
    const keys = Object.keys(updates)
    if (keys.length > 0) {
      const setClause = keys.map((k) => `${k} = ?`).join(', ')
      db.prepare(`UPDATE ${table} SET ${setClause} WHERE rowid = ?`).run(
        ...keys.map((k) => updates[k]),
        row._rid,
      )
      fixedRows++
      console.log(`  ${table} rowid=${row._rid}: 修复字段 ${keys.join(', ')}`)
    }
  }
}

console.log(`\n扫描 ${scannedRows} 行，修复 ${fixedRows} 行 / ${fixedCells} 个字段。`)
db.close()
