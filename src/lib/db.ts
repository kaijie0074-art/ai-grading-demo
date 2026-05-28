import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { logger } from './logger'

// Next 在 production build 阶段会并发 import 所有 API routes 来 trace deps + collect page data；
// 多 worker 同时打开同一个 app.db 会触发 SQLITE_BUSY。build 阶段用每 worker 独立的 in-memory db，
// 绕开 file lock；runtime 才用真正的持久化文件。
const IS_BUILD_PHASE = process.env.NEXT_PHASE === 'phase-production-build'

const dataDir = path.join(process.cwd(), 'data')
if (!IS_BUILD_PHASE && !fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true })
}

const db = IS_BUILD_PHASE
  ? new Database(':memory:')
  : new Database(path.join(dataDir, 'app.db'))

// 关键：SQLite 默认外键约束关闭，必须显式开启，否则所有 ON DELETE CASCADE / SET NULL 都不生效。
db.pragma('foreign_keys = ON')
// WAL 模式：Next.js 多路由并发读写时显著降低写阻塞。
db.pragma('journal_mode = WAL')

/**
 * 幂等地给已存在的表补列：列已存在则跳过，否则执行 ALTER TABLE ADD COLUMN。
 *
 * 取代本文件历史上两种等价但散乱的写法：
 *   1. PRAGMA table_info(...) + columnNames.includes(...) 判断
 *   2. try { ALTER TABLE ... ADD COLUMN } catch {}（靠 duplicate column 报错兜底）
 *
 * @param table      表名
 * @param column     列名
 * @param definition 列定义，如 'TEXT'、"INTEGER NOT NULL DEFAULT 0"
 */
function addColumnIfMissing(table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]
  if (!cols.some(c => c.name === column)) {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
    } catch (e) {
      // next build 多 worker 进程会并发打开同一个 app.db：两个进程可能都通过了上面的
      // PRAGMA 检查后再各自 ALTER，后一个会报 "duplicate column name"。该报错可安全忽略，
      // 列已存在即满足幂等语义；其它错误照常抛出。
      if (!(e instanceof Error && /duplicate column name/i.test(e.message))) throw e
    }
  }
}

/**
 * 一次性迁移记录。
 *
 * 基线表结构仍用 `CREATE TABLE IF NOT EXISTS` + `addColumnIfMissing` 幂等构建——这部分
 * 天然可重入、无需记录。`runOnceMigration` 专门负责"一次性数据迁移/回填"：
 *   - 用 schema_migrations 表确保每个步骤只跑一次；
 *   - 出错不再静默 `catch {}`，而是 `logger.error` 大声报出来，且不记录 → 下次启动重试。
 */
db.exec(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)

function runOnceMigration(id: string, name: string, fn: () => void): void {
  const done = db.prepare('SELECT 1 FROM schema_migrations WHERE id = ?').get(id)
  if (done) return
  try {
    fn()
    db.prepare('INSERT INTO schema_migrations (id, name) VALUES (?, ?)').run(id, name)
    logger.info(`[migration] 已应用：${id} — ${name}`)
  } catch (e) {
    logger.error(`[migration] 失败（未记录，下次启动重试）：${id} — ${name}：`, e instanceof Error ? e.message : e)
  }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS grading_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    standard_answer TEXT NOT NULL,
    grading_criteria TEXT NOT NULL,
    student_answer TEXT NOT NULL,
    ai_result TEXT NOT NULL,
    is_correct INTEGER NOT NULL,
    score TEXT NOT NULL,
    primary_error_tag TEXT NOT NULL,
    confidence INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// V0.3 / V0.5 / V0.6: grading_records 历次补列
addColumnIfMissing('grading_records', 'teacher_is_correct', 'INTEGER')
addColumnIfMissing('grading_records', 'teacher_score', 'TEXT')
addColumnIfMissing('grading_records', 'teacher_primary_error_tag', 'TEXT')
addColumnIfMissing('grading_records', 'teacher_secondary_error_tag', 'TEXT')
addColumnIfMissing('grading_records', 'teacher_note', 'TEXT')
addColumnIfMissing('grading_records', 'review_status', "TEXT NOT NULL DEFAULT 'pending'")
addColumnIfMissing('grading_records', 'reviewed_at', 'TEXT')
addColumnIfMissing('grading_records', 'student_name', "TEXT NOT NULL DEFAULT ''")
addColumnIfMissing('grading_records', 'student_id', 'INTEGER')
addColumnIfMissing('grading_records', 'question_id', 'INTEGER')

// V0.6: 创建班级表
db.exec(`
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// V0.6: 创建学生表
db.exec(`
  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    class_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL
  )
`)

// V0.6: 创建题库表
db.exec(`
  CREATE TABLE IF NOT EXISTS questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    question_text TEXT NOT NULL,
    standard_answer TEXT NOT NULL,
    grading_criteria TEXT NOT NULL,
    difficulty INTEGER NOT NULL DEFAULT 3,
    common_errors TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// V0.4: 创建错题复习包表
db.exec(`
  CREATE TABLE IF NOT EXISTS review_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    grading_record_id INTEGER NOT NULL UNIQUE,
    correction_task TEXT NOT NULL,
    same_type_questions TEXT NOT NULL,
    variant_questions TEXT NOT NULL,
    retest_question TEXT NOT NULL,
    teacher_usage_note TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (grading_record_id) REFERENCES grading_records(id) ON DELETE CASCADE
  )
`)

// V0.5: 创建家长周报表
db.exec(`
  CREATE TABLE IF NOT EXISTS parent_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_name TEXT NOT NULL,
    record_ids TEXT NOT NULL,
    period TEXT NOT NULL,
    ai_draft TEXT NOT NULL DEFAULT '',
    final_content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// V1.0: 添加题目状态字段
addColumnIfMissing('questions', 'status', "TEXT NOT NULL DEFAULT 'active'")

// V1.0: 添加复习包状态追踪字段
addColumnIfMissing('review_packages', 'status', "TEXT NOT NULL DEFAULT 'draft'")
addColumnIfMissing('review_packages', 'completion_status', 'TEXT')
addColumnIfMissing('review_packages', 'retest_result', 'TEXT')
addColumnIfMissing('review_packages', 'mastery_status', 'TEXT')

// V1.0: 添加周报发送记录字段
addColumnIfMissing('parent_reports', 'sent_at', 'TEXT')
addColumnIfMissing('parent_reports', 'sent_by', "TEXT DEFAULT ''")

// V1.0: 添加批改记录关联作业字段
addColumnIfMissing('grading_records', 'homework_id', 'INTEGER')

// 旧版单题作业系统（homeworks / homework_submissions）已退役：不再建表。
// 现役系统为 objective_homeworks / objective_submissions（见下文）。
// 存量数据库里若有遗留旧表，保持原样不动（惰性遗留，不再纳入备份）。

// V1.1: classes 增加 description 字段
addColumnIfMissing('classes', 'description', "TEXT NOT NULL DEFAULT ''")

// V1.1: questions 增加 class_id 字段
addColumnIfMissing('questions', 'class_id', 'INTEGER')

// V1.1: grading_records 增加 class_id 字段
addColumnIfMissing('grading_records', 'class_id', 'INTEGER')

// 客观题作业系统
db.exec(`
  CREATE TABLE IF NOT EXISTS objective_homeworks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    class_id INTEGER NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'published',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE
  )
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS objective_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    question_type TEXT NOT NULL,
    question_text TEXT NOT NULL,
    options TEXT DEFAULT '[]',
    standard_answer TEXT NOT NULL,
    acceptable_answers TEXT DEFAULT '',
    knowledge_point TEXT DEFAULT '',
    explanation TEXT DEFAULT '',
    score REAL NOT NULL DEFAULT 0,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (homework_id) REFERENCES objective_homeworks(id) ON DELETE CASCADE
  )
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS objective_submissions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    student_name TEXT NOT NULL,
    total_score REAL NOT NULL DEFAULT 0,
    max_score REAL NOT NULL DEFAULT 0,
    submitted_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (homework_id) REFERENCES objective_homeworks(id) ON DELETE CASCADE
  )
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS objective_answers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    submission_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    student_answer TEXT DEFAULT '',
    is_correct INTEGER NOT NULL DEFAULT 0,
    score REAL NOT NULL DEFAULT 0,
    standard_answer TEXT NOT NULL,
    knowledge_point TEXT DEFAULT '',
    FOREIGN KEY (submission_id) REFERENCES objective_submissions(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES objective_questions(id) ON DELETE CASCADE
  )
`)

// 客观题复核字段
addColumnIfMissing('objective_answers', 'teacher_is_correct', 'INTEGER')
addColumnIfMissing('objective_answers', 'teacher_score', 'REAL')
addColumnIfMissing('objective_answers', 'teacher_note', "TEXT DEFAULT ''")
addColumnIfMissing('objective_answers', 'review_status', "TEXT NOT NULL DEFAULT 'pending'")

// item 10: 作业逐题断点保存——服务端草稿（跨设备 / localStorage 被清也能恢复）
// 一份作业 + 一个学生一条草稿；提交后由 submit 路由删除。
// security: UNIQUE 键基于 student_id（不再是 student_name），否则重名学生互相覆盖草稿。
// student_id 列在下面 addColumnIfMissing 里补；老库通过 runOnceMigration 005 切换 UNIQUE。
db.exec(`
  CREATE TABLE IF NOT EXISTS homework_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    homework_id INTEGER NOT NULL,
    student_id INTEGER,
    student_name TEXT NOT NULL,
    answers_json TEXT NOT NULL DEFAULT '{}',
    current_index INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    UNIQUE(homework_id, student_id),
    FOREIGN KEY (homework_id) REFERENCES objective_homeworks(id) ON DELETE CASCADE
  )
`)

// 客观题复习包表
db.exec(`
  CREATE TABLE IF NOT EXISTS objective_review_packages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL UNIQUE,
    correction_task TEXT NOT NULL,
    same_type_questions TEXT NOT NULL DEFAULT '[]',
    variant_questions TEXT NOT NULL DEFAULT '[]',
    retest_question TEXT NOT NULL DEFAULT '{}',
    teacher_usage_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  )
`)

// V1.4: 学生端错题分析与同类练习
db.exec(`
  CREATE TABLE IF NOT EXISTS wrong_question_analyses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL UNIQUE,
    test_point TEXT NOT NULL DEFAULT '',
    correct_thinking TEXT NOT NULL DEFAULT '',
    mistake_reason TEXT NOT NULL DEFAULT '',
    problem_reflected TEXT NOT NULL DEFAULT '',
    study_suggestion TEXT NOT NULL DEFAULT '',
    student_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  )
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS practice_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL,
    question_type TEXT NOT NULL,
    question_text TEXT NOT NULL,
    options TEXT DEFAULT '[]',
    standard_answer TEXT NOT NULL,
    acceptable_answers TEXT DEFAULT '',
    explanation TEXT DEFAULT '',
    knowledge_point TEXT DEFAULT '',
    difficulty INTEGER NOT NULL DEFAULT 3,
    order_index INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  )
`)

db.exec(`
  CREATE TABLE IF NOT EXISTS practice_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL,
    student_answer_1 TEXT DEFAULT '',
    student_answer_2 TEXT DEFAULT '',
    student_answer_3 TEXT DEFAULT '',
    correct_count INTEGER NOT NULL DEFAULT 0,
    total_count INTEGER NOT NULL DEFAULT 3,
    details TEXT DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (answer_id) REFERENCES objective_answers(id) ON DELETE CASCADE
  )
`)

// V1.5: 家长周报支持客观题作业
addColumnIfMissing('parent_reports', 'homework_id', 'INTEGER')
addColumnIfMissing('parent_reports', 'submission_id', 'INTEGER')
addColumnIfMissing('parent_reports', 'source_data_json', "TEXT DEFAULT ''")
addColumnIfMissing('parent_reports', 'error_message', "TEXT DEFAULT ''")

// V1.8: 周报类型字段
addColumnIfMissing('parent_reports', 'report_type', "TEXT NOT NULL DEFAULT 'single'")

// V1.9: 周报模板表
db.exec(`
  CREATE TABLE IF NOT EXISTS report_templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    tone TEXT NOT NULL DEFAULT '',
    prompt_text TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// 初始化默认模板
const templateCount = (db.prepare('SELECT COUNT(*) as c FROM report_templates').get() as { c: number }).c
if (templateCount === 0) {
  const insertTemplate = db.prepare(`
    INSERT INTO report_templates (name, description, tone, prompt_text, is_default) VALUES (?, ?, ?, ?, ?)
  `)
  insertTemplate.run(
    '专业诊断版',
    '语气专业、客观，侧重学习数据分析和问题诊断',
    '专业、客观、数据驱动',
    '请以专业教培老师的身份撰写周报。重点分析学习数据，用具体数字说明问题，给出可量化的改进建议。语气客观专业，避免过度表扬或批评。',
    1
  )
  insertTemplate.run(
    '温和鼓励版',
    '语气温暖、鼓励为主，侧重肯定进步和激发信心',
    '温暖、鼓励、积极',
    '请以温暖鼓励的语气撰写周报。先肯定孩子的努力和进步，再温和地指出需要改进的地方。多用"可以尝试""建议"等柔和措辞，让家长感受到老师对孩子的关心。',
    0
  )
  insertTemplate.run(
    '简洁反馈版',
    '简洁明了，重点突出，适合忙碌的家长快速阅读',
    '简洁、直接、重点突出',
    '请以简洁明了的风格撰写周报。每个部分控制在1-2句话，重点数据用数字标注，避免冗长描述。家长可以在1分钟内了解孩子的学习状况。',
    0
  )
}

// V2.3: 作业截止时间和发布时间
addColumnIfMissing('objective_homeworks', 'deadline', 'TEXT')
addColumnIfMissing('objective_homeworks', 'published_at', 'TEXT')

// V3.2: 家长周报分享 token
addColumnIfMissing('parent_reports', 'share_token', "TEXT DEFAULT ''")

// 为旧数据生成 share_token
const emptyTokens = db.prepare("SELECT COUNT(*) as c FROM parent_reports WHERE share_token = '' OR share_token IS NULL").get() as { c: number }
if (emptyTokens.c > 0) {
  const rows = db.prepare("SELECT id FROM parent_reports WHERE share_token = '' OR share_token IS NULL").all() as { id: number }[]
  const update = db.prepare("UPDATE parent_reports SET share_token = ? WHERE id = ?")
  for (const row of rows) {
    update.run(crypto.randomBytes(16).toString('hex'), row.id)
  }
}

// Feature ③: 家长反馈通道 — parent_reports 加 5 列（已看 / 留言 / 老师回复 时间戳）
addColumnIfMissing('parent_reports', 'parent_viewed_at', 'TEXT')
addColumnIfMissing('parent_reports', 'parent_feedback', 'TEXT')
addColumnIfMissing('parent_reports', 'parent_feedback_at', 'TEXT')
addColumnIfMissing('parent_reports', 'teacher_reply', 'TEXT')
addColumnIfMissing('parent_reports', 'teacher_reply_at', 'TEXT')

// V3.2: 家长查看码
addColumnIfMissing('students', 'parent_view_code', "TEXT DEFAULT ''")

// 为旧学生生成 6 位查看码
const emptyCodes = db.prepare("SELECT COUNT(*) as c FROM students WHERE parent_view_code = '' OR parent_view_code IS NULL").get() as { c: number }
if (emptyCodes.c > 0) {
  const rows = db.prepare("SELECT id FROM students WHERE parent_view_code = '' OR parent_view_code IS NULL").all() as { id: number }[]
  const update = db.prepare("UPDATE students SET parent_view_code = ? WHERE id = ?")
  for (const row of rows) {
    // crypto.randomInt 是 CSPRNG，Math.random 不是，6 位码本身空间小但至少种子要可靠
    const code = String(crypto.randomInt(100000, 1000000))
    update.run(code, row.id)
  }
}

// V4: 错题分析增加 viewed_at 字段
addColumnIfMissing('wrong_question_analyses', 'viewed_at', "TEXT DEFAULT ''")

// 学习面板：教师备注表
db.exec(`
  CREATE TABLE IF NOT EXISTS student_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )
`)

// 学生AI画像表：保存AI生成的诊断摘要
db.exec(`
  CREATE TABLE IF NOT EXISTS student_ai_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    parent_summary TEXT NOT NULL DEFAULT '',
    teacher_suggestion TEXT NOT NULL DEFAULT '',
    priority_knowledge_points TEXT NOT NULL DEFAULT '[]',
    next_actions TEXT NOT NULL DEFAULT '[]',
    generated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )
`)

// 错因标签库
db.exec(`
  CREATE TABLE IF NOT EXISTS error_reason_tags (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// 填充默认错因标签
const errorTagCount = (db.prepare('SELECT COUNT(*) as c FROM error_reason_tags').get() as { c: number }).c
if (errorTagCount === 0) {
  const insertTag = db.prepare('INSERT INTO error_reason_tags (name, description, is_default) VALUES (?, ?, 1)')
  insertTag.run('概念不清', '对定义、公式、规则等基础概念理解不透彻')
  insertTag.run('方法不会', '不知道该用什么方法或步骤来解题')
  insertTag.run('审题失误', '遗漏条件、看错关键词、误解题意')
  insertTag.run('计算错误', '计算过程中的算术或运算错误')
  insertTag.run('记忆不牢', '学过但遗忘，知识点记忆不牢固')
  insertTag.run('迁移失败', '原题会做，但变式题或新情境不会灵活运用')
  insertTag.run('粗心习惯', '抄错数字、看错选项等粗心大意')
  insertTag.run('表达不规范', '解题过程或答案表述不规范')
}

// 错题分析增加错因字段
addColumnIfMissing('wrong_question_analyses', 'primary_error_reason', "TEXT DEFAULT ''")
addColumnIfMissing('wrong_question_analyses', 'secondary_error_reason', "TEXT DEFAULT ''")
addColumnIfMissing('wrong_question_analyses', 'error_reason_explanation', "TEXT DEFAULT ''")
addColumnIfMissing('wrong_question_analyses', 'error_reason_confidence', 'INTEGER DEFAULT 0')
addColumnIfMissing('wrong_question_analyses', 'error_reason_source', "TEXT DEFAULT 'ai'")
addColumnIfMissing('wrong_question_analyses', 'teacher_confirmed_error_reason', "TEXT DEFAULT ''")

// 班级教学建议报告表
db.exec(`
  CREATE TABLE IF NOT EXISTS class_teaching_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    subject TEXT DEFAULT '',
    report_scope TEXT NOT NULL DEFAULT 'class_period',
    homework_id INTEGER,
    start_date TEXT,
    end_date TEXT,
    source_data_json TEXT DEFAULT '',
    ai_result_json TEXT DEFAULT '',
    content TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT,
    reviewed_at TEXT
  )
`)

// 课后跟进任务表
db.exec(`
  CREATE TABLE IF NOT EXISTS follow_up_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_type TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    student_id INTEGER,
    student_name TEXT DEFAULT '',
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    homework_id INTEGER,
    submission_id INTEGER,
    knowledge_point TEXT DEFAULT '',
    error_reason TEXT DEFAULT '',
    related_entity_type TEXT DEFAULT '',
    related_entity_id INTEGER,
    priority TEXT NOT NULL DEFAULT 'medium',
    status TEXT NOT NULL DEFAULT 'pending',
    suggested_action TEXT DEFAULT '',
    generated_by TEXT NOT NULL DEFAULT 'rule',
    due_date TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT,
    completed_at TEXT,
    completed_note TEXT
  )
`)

// 试卷导入与同类题生成
db.exec(`
  CREATE TABLE IF NOT EXISTS exam_imports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    file_type TEXT NOT NULL,
    file_path TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    grade TEXT NOT NULL DEFAULT '',
    class_id INTEGER,
    class_name TEXT NOT NULL DEFAULT '',
    raw_text TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'uploaded',
    error_message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )
`)

// exam_imports note 字段
addColumnIfMissing('exam_imports', 'note', "TEXT NOT NULL DEFAULT ''")
addColumnIfMissing('exam_imports', 'images_html', "TEXT NOT NULL DEFAULT ''")
addColumnIfMissing('exam_imports', 'images_dir', "TEXT NOT NULL DEFAULT ''")
// images_ext_map：JSON 字符串，记录 [图片N] → 实际落盘扩展名（jpg/jpeg/png）。
// 老数据没填的字段会是 '' 或 '{}'；前端 inlineImagePlaceholders 拿不到时降级走 .png + onError fallback。
// 修复 "jpg 题图在题卡里 404" —— 见 src/app/(teacher)/objective-homeworks/_components/shared.tsx::inlineImagePlaceholders
addColumnIfMissing('exam_imports', 'images_ext_map', "TEXT NOT NULL DEFAULT '{}'")

db.exec(`
  CREATE TABLE IF NOT EXISTS imported_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    exam_import_id INTEGER NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    question_type TEXT NOT NULL DEFAULT 'unknown',
    question_text TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '[]',
    standard_answer TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'medium',
    source_text TEXT NOT NULL DEFAULT '',
    is_selected INTEGER NOT NULL DEFAULT 0,
    teacher_edited INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (exam_import_id) REFERENCES exam_imports(id) ON DELETE CASCADE
  )
`)

// Feature ②: 错题 AI 多轮答疑对话表
// 一个 answer_id（错题）下的对话历史，role = 'user' | 'assistant'，按 id 升序即为时间顺序。
// 复合索引 (answer_id, id) 既覆盖按错题查历史，又能用 id DESC 拿最近 N 轮。
db.exec(`
  CREATE TABLE IF NOT EXISTS wrong_question_chat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_id INTEGER NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_wrong_question_chat_answer ON wrong_question_chat(answer_id, id)`)

// Feature ④: 报告送达通知系统（邮件版）
// students 加 parent_email；parent_reports 加 4 列发送追踪。
addColumnIfMissing('students', 'parent_email', 'TEXT')
addColumnIfMissing('parent_reports', 'delivery_method', 'TEXT')
addColumnIfMissing('parent_reports', 'delivery_attempted_at', 'TEXT')
addColumnIfMissing('parent_reports', 'delivery_success', 'INTEGER')
addColumnIfMissing('parent_reports', 'delivery_error', 'TEXT')

// Group 5 (P1-B): 数据归档机制 — 为 8 张可归档表加 archived 字段
// archived=0（默认）表示活跃，archived=1 表示已归档（不删除数据，列表 API 默认过滤）。
for (const tbl of ['classes', 'students', 'objective_homeworks', 'parent_reports', 'class_teaching_reports', 'follow_up_tasks', 'questions', 'exam_imports']) {
  addColumnIfMissing(tbl, 'archived', 'INTEGER NOT NULL DEFAULT 0')
}

db.exec(`
  CREATE TABLE IF NOT EXISTS generated_similar_questions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_imported_question_id INTEGER NOT NULL,
    exam_import_id INTEGER NOT NULL,
    question_type TEXT NOT NULL DEFAULT 'choice',
    question_text TEXT NOT NULL DEFAULT '',
    options TEXT NOT NULL DEFAULT '[]',
    standard_answer TEXT NOT NULL DEFAULT '',
    acceptable_answers TEXT NOT NULL DEFAULT '',
    explanation TEXT NOT NULL DEFAULT '',
    knowledge_point TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT 'medium',
    similarity_note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    FOREIGN KEY (source_imported_question_id) REFERENCES imported_questions(id) ON DELETE CASCADE,
    FOREIGN KEY (exam_import_id) REFERENCES exam_imports(id) ON DELETE CASCADE
  )
`)

// ============================================================
// Step 1 (鉴权骨架): 教师账号 / 会话 / 重置密码 token
// 全部 idempotent，且失败不阻塞 db 初始化（外层 try-catch 见末尾）。
// ============================================================
db.exec(`
  CREATE TABLE IF NOT EXISTS teachers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    email TEXT,
    display_name TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_teachers_username ON teachers(username)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_teachers_email ON teachers(email)`)

db.exec(`
  CREATE TABLE IF NOT EXISTS teacher_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    user_agent TEXT,
    ip TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_teacher_sessions_token ON teacher_sessions(token)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_teacher_sessions_teacher ON teacher_sessions(teacher_id)`)

db.exec(`
  CREATE TABLE IF NOT EXISTS password_reset_tokens (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    token TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_reset_tokens_token ON password_reset_tokens(token)`)

// 答题卡（V1：手动配置题型，生成可打印答题卡）
db.exec(`
  CREATE TABLE IF NOT EXISTS answer_sheets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    template_id TEXT NOT NULL UNIQUE,
    paper_name TEXT NOT NULL,
    config_json TEXT NOT NULL,
    layout_version TEXT NOT NULL DEFAULT 'v1',
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_answer_sheets_owner ON answer_sheets(owner_teacher_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_answer_sheets_template_id ON answer_sheets(template_id)`)

// 答题卡扫描批改记录（迭代 3）
db.exec(`
  CREATE TABLE IF NOT EXISTS answer_sheet_scans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    answer_sheet_id INTEGER NOT NULL,
    student_id INTEGER,
    student_name TEXT,
    photo_path TEXT NOT NULL,
    qr_decoded TEXT,
    recognized_answers TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    total INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'done',
    error_message TEXT,
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (answer_sheet_id) REFERENCES answer_sheets(id) ON DELETE CASCADE
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_sheet_scans_sheet ON answer_sheet_scans(answer_sheet_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_sheet_scans_owner ON answer_sheet_scans(owner_teacher_id)`)
// Bug 4 (W2)：防止同一张答题卡同一学生重复扫描计数翻倍。
// student_id 当前允许 NULL（识别失败/无 QR 时），所以用 partial unique index：
// 只对 status='done' 且 student_id 非空的成功扫描去重；失败/未识别记录不参与。
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_sheet_scans_uniq_done_student
  ON answer_sheet_scans(answer_sheet_id, student_id)
  WHERE student_id IS NOT NULL AND status = 'done'
`)

// 备课记录（持久化每次解析+教师批注+重点题选择+笔记）
db.exec(`
  CREATE TABLE IF NOT EXISTS lesson_preps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    paper_name TEXT NOT NULL,
    subject TEXT DEFAULT '',
    grade TEXT DEFAULT '',
    material_type TEXT DEFAULT '',
    lesson_summary TEXT DEFAULT '',
    items_json TEXT NOT NULL,           -- LessonItem 数组，每项含 is_key / deep_analysis
    answer_key_json TEXT,                -- 教师额外上传的答案/解析（可选）
    teacher_notes TEXT DEFAULT '',
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_lesson_preps_owner ON lesson_preps(owner_teacher_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_lesson_preps_class ON lesson_preps(class_id)`)

// 专项练习任务（按薄弱知识点派题给学生回家练，含进度追踪 + 终测闭环）
db.exec(`
  CREATE TABLE IF NOT EXISTS practice_tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    class_id INTEGER,
    class_name TEXT DEFAULT '',
    source_type TEXT NOT NULL DEFAULT 'answer_sheet',  -- answer_sheet / manual
    source_id INTEGER,
    knowledge_points TEXT NOT NULL,        -- JSON 数组 ['菱形对角线', ...]
    items_json TEXT NOT NULL,              -- 题目快照 [{question_id, knowledge_point, question_text, standard_answer, difficulty}, ...]
    finaltest_items_json TEXT,              -- 终测题快照（达标后才填）
    deadline TEXT,
    pass_threshold INTEGER NOT NULL DEFAULT 80,  -- 通过百分比
    status TEXT NOT NULL DEFAULT 'open',         -- open / closed
    owner_teacher_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_practice_tasks_owner ON practice_tasks(owner_teacher_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_practice_tasks_class ON practice_tasks(class_id)`)

// 每个 (任务 × 学生) 的进度
db.exec(`
  CREATE TABLE IF NOT EXISTS practice_task_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    student_id INTEGER,
    student_name TEXT NOT NULL,
    class_id INTEGER NOT NULL,
    current_index INTEGER NOT NULL DEFAULT 0,        -- 当前做到第几题（0-based）
    correct_count INTEGER NOT NULL DEFAULT 0,
    attempt_count INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT,                                -- 练习完成时间（不含终测）
    finaltest_score INTEGER,                          -- 终测分数 0-100
    finaltest_passed INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'in_progress',       -- in_progress / done_practice / passed / failed_final
    started_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    UNIQUE(task_id, student_name, class_id),
    FOREIGN KEY (task_id) REFERENCES practice_tasks(id) ON DELETE CASCADE
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_practice_progress_task ON practice_task_progress(task_id)`)
// 迭代：终测题改为每个学生独立（重测时换题）— idempotent 加列
addColumnIfMissing('practice_task_progress', 'finaltest_items_json', 'TEXT')
// Bug 5 (W2)：终测尝试次数计数（独立于练习的 attempt_count）。
// submit 时 += 1，达到任务 max_finaltest_attempts 后拒绝再提交。
// retake 不重置：累计上限是反作弊的硬约束，不允许通过点重练绕过。
addColumnIfMissing('practice_task_progress', 'finaltest_attempt_count', 'INTEGER NOT NULL DEFAULT 0')
// Bug 5 (W2)：任务级配置——终测最多允许尝试次数。
addColumnIfMissing('practice_tasks', 'max_finaltest_attempts', 'INTEGER NOT NULL DEFAULT 3')

// 每次答题（含错题重答 + 终测）
db.exec(`
  CREATE TABLE IF NOT EXISTS practice_task_attempts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    task_id INTEGER NOT NULL,
    progress_id INTEGER NOT NULL,
    student_name TEXT NOT NULL,
    item_index INTEGER NOT NULL,
    phase TEXT NOT NULL DEFAULT 'practice',  -- practice / final
    question_snapshot TEXT NOT NULL,         -- 题目当时的 JSON
    student_answer TEXT,
    is_correct INTEGER,
    ai_explanation TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (task_id) REFERENCES practice_tasks(id) ON DELETE CASCADE,
    FOREIGN KEY (progress_id) REFERENCES practice_task_progress(id) ON DELETE CASCADE
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_practice_attempts_progress ON practice_task_attempts(progress_id)`)

// 答题卡扫描：持久化逐题批改明细，让扫描记录自包含、可被历史视图直接渲染
addColumnIfMissing('answer_sheet_scans', 'per_question_json', "TEXT NOT NULL DEFAULT '[]'")
// 答题卡扫描：低置信度人工订正时间戳（item 6）
addColumnIfMissing('answer_sheet_scans', 'corrected_at', 'TEXT')
// 答题卡扫描：AI 识别时标记的低置信度题号，持久化供人工订正定位（item 6）
addColumnIfMissing('answer_sheet_scans', 'low_confidence_json', "TEXT NOT NULL DEFAULT '[]'")

// ============================================================
// 产品体验整改（2026-05-22）：通知 / 家校会话 / 家长会话 / 游戏化 / 渠道日志
// 详见 CHANGELOG-UX-IMPROVEMENTS.md。全部 idempotent。
// ============================================================

// item 2: 教师端站内通知（顶栏铃铛）。teacher_id 即归属；read_at 为空表示未读。
db.exec(`
  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_id INTEGER NOT NULL,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    link TEXT NOT NULL DEFAULT '',
    related_type TEXT NOT NULL DEFAULT '',
    related_id INTEGER,
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_notifications_teacher ON notifications(teacher_id, id)`)

// item 20: 家校留言会话（多轮）。一个学生一条会话线，按 id 升序即时间顺序。
db.exec(`
  CREATE TABLE IF NOT EXISTS family_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    class_id INTEGER,
    owner_teacher_id INTEGER,
    sender_role TEXT NOT NULL,
    sender_name TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'message',
    read_by_teacher_at TEXT,
    read_by_parent_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_family_messages_student ON family_messages(student_id, id)`)

// item 15: 家长会话——按 班级+姓名+查看码 验证一次后发 token，免重复输码。
db.exec(`
  CREATE TABLE IF NOT EXISTS parent_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token TEXT NOT NULL UNIQUE,
    student_id INTEGER NOT NULL,
    class_id INTEGER NOT NULL,
    student_name TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )
`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_parent_sessions_token ON parent_sessions(token)`)

// security: 学生会话——PIN 登录通过后发 30 天 token，API 层用它校验身份。
// 此前学生端 API 没有 session，全靠 body 里的 student_name 自证身份（可任意伪造）。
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

// security: 给学生身份相关的提交/草稿加 student_id，用于受信身份匹配（不再信 body 里的 student_name）
addColumnIfMissing('objective_submissions', 'student_id', 'INTEGER')
addColumnIfMissing('homework_drafts', 'student_id', 'INTEGER')
db.exec(`CREATE INDEX IF NOT EXISTS idx_objective_submissions_student_id ON objective_submissions(student_id)`)
db.exec(`CREATE INDEX IF NOT EXISTS idx_homework_drafts_student_id ON homework_drafts(student_id)`)

// 存量数据回填 student_id：按 student_name + 该作业的 class_id 在 students 表里匹配。
// 重名匹配不到的留 NULL，不影响新提交（新提交一定带 student_id）。
runOnceMigration('003_backfill_objective_submissions_student_id', '存量客观题提交回填 student_id', () => {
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
runOnceMigration('004_backfill_homework_drafts_student_id', '存量作业草稿回填 student_id', () => {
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

// security: 学生练习任务进度按 student_id 校验归属（替代 student_name）。
// 存量数据 student_id 为 NULL，按 (student_name + class_id) 在 students 表匹配回填；重名匹配不到留 NULL。
db.exec(`CREATE INDEX IF NOT EXISTS idx_practice_progress_student_id ON practice_task_progress(student_id)`)
runOnceMigration('006_backfill_practice_task_progress_student_id', '存量练习任务进度回填 student_id', () => {
  db.exec(`
    UPDATE practice_task_progress
    SET student_id = (
      SELECT s.id FROM students s
      WHERE s.name = practice_task_progress.student_name
        AND s.class_id = practice_task_progress.class_id
      LIMIT 1
    )
    WHERE student_id IS NULL
  `)
})

// security r2: 老库 homework_drafts 表的 UNIQUE 仍是 (homework_id, student_name)，重名学生互覆盖。
// 重建表，把 UNIQUE 切到 (homework_id, student_id)。SQLite 不支持 ALTER 表内约束，只能：
//   1) 删 student_id 为 NULL 的孤儿草稿（无法定位归属，留着会让 UNIQUE 索引拒绝插入）；
//   2) 建新表 → 复制数据 → DROP 旧表 → RENAME。
// runOnce 保证只执行一次；新库走上面的 CREATE TABLE IF NOT EXISTS，本迁移空跑（数据已对齐）。
runOnceMigration('005_homework_drafts_uniq_to_student_id', 'homework_drafts UNIQUE 改为 (homework_id, student_id)', () => {
  const info = db.prepare(`PRAGMA index_list(homework_drafts)`).all() as { name: string; unique: number }[]
  // 老库的内置 UNIQUE 索引名形如 sqlite_autoindex_homework_drafts_1，列定义里有 student_name 才需要迁移
  const cols = db.prepare(`PRAGMA table_info(homework_drafts)`).all() as { name: string }[]
  const hasStudentId = cols.some(c => c.name === 'student_id')
  if (!hasStudentId) {
    // 极旧版无 student_id 列，先补上（004 已加，但保险起见再判一次）
    db.exec(`ALTER TABLE homework_drafts ADD COLUMN student_id INTEGER`)
  }

  // 探测现有 UNIQUE 是否已是 (homework_id, student_id)：若是则空跑
  let needsRebuild = true
  for (const idx of info) {
    if (!idx.unique) continue
    const idxCols = db.prepare(`PRAGMA index_info(${idx.name})`).all() as { name: string }[]
    const colNames = idxCols.map(c => c.name).sort().join(',')
    if (colNames === 'homework_id,student_id') {
      needsRebuild = false
      break
    }
  }
  if (!needsRebuild) return

  // 删除 student_id 为 NULL 的孤儿草稿——无法定位归属，留着也只是浪费空间且会污染 UNIQUE
  db.exec(`DELETE FROM homework_drafts WHERE student_id IS NULL`)

  db.exec(`
    CREATE TABLE homework_drafts_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      homework_id INTEGER NOT NULL,
      student_id INTEGER,
      student_name TEXT NOT NULL,
      answers_json TEXT NOT NULL DEFAULT '{}',
      current_index INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      UNIQUE(homework_id, student_id),
      FOREIGN KEY (homework_id) REFERENCES objective_homeworks(id) ON DELETE CASCADE
    )
  `)
  db.exec(`
    INSERT INTO homework_drafts_new (id, homework_id, student_id, student_name, answers_json, current_index, updated_at)
    SELECT id, homework_id, student_id, student_name, answers_json, current_index, updated_at FROM homework_drafts
  `)
  db.exec(`DROP TABLE homework_drafts`)
  db.exec(`ALTER TABLE homework_drafts_new RENAME TO homework_drafts`)
  // RENAME 后老的非唯一索引随之消失，重建（与上面 CREATE INDEX IF NOT EXISTS 语义一致）。
  db.exec(`CREATE INDEX IF NOT EXISTS idx_homework_drafts_student_id ON homework_drafts(student_id)`)
})

// item 14: 学生游戏化——连击天数 / 累计正确 / 徽章。知识点地图由答题数据现算。
db.exec(`
  CREATE TABLE IF NOT EXISTS student_gamification (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL UNIQUE,
    current_streak INTEGER NOT NULL DEFAULT 0,
    longest_streak INTEGER NOT NULL DEFAULT 0,
    last_active_date TEXT,
    total_correct INTEGER NOT NULL DEFAULT 0,
    total_attempts INTEGER NOT NULL DEFAULT 0,
    badges_json TEXT NOT NULL DEFAULT '[]',
    updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  )
`)

// item 19: 通知渠道发送日志（邮件 / 微信 / 短信）。微信/短信为接入点占位。
db.exec(`
  CREATE TABLE IF NOT EXISTS notification_deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    channel TEXT NOT NULL,
    recipient TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    related_type TEXT NOT NULL DEFAULT '',
    related_id INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    error TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  )
`)

// item 9: 学生 PIN 登录——班级内唯一的 4 位码，免输姓名。
addColumnIfMissing('students', 'login_pin', "TEXT NOT NULL DEFAULT ''")

// 业务表加 owner_teacher_id 字段（idempotent）。导出以供 backup/import 做归属修复复用。
export const OWNED_TABLES = [
  'classes',
  'students',
  'objective_homeworks',
  'questions',
  'exam_imports',
  'parent_reports',
  'class_teaching_reports',
  'follow_up_tasks',
  'report_templates',
  'answer_sheets',
  'lesson_preps',
  'practice_tasks',
] as const

for (const tbl of OWNED_TABLES) {
  addColumnIfMissing(tbl, 'owner_teacher_id', 'INTEGER')
}

// Bootstrap：如果 teachers 表为空，创建默认 admin；并把 NULL 归属的存量数据归到该 admin
// 失败不阻塞 db 初始化
try {
  const teacherCount = (db.prepare('SELECT COUNT(*) as c FROM teachers').get() as { c: number }).c
  let adminId: number | null = null
  if (teacherCount === 0) {
    const initialPassword = process.env.INITIAL_ADMIN_PASSWORD || 'admin123'
    const hash = bcrypt.hashSync(initialPassword, 10)
    const result = db.prepare(`
      INSERT INTO teachers (username, password_hash, email, display_name, status, is_admin)
      VALUES (?, ?, NULL, ?, 'active', 1)
    `).run('admin', hash, '管理员')
    adminId = Number(result.lastInsertRowid)
    if (!process.env.INITIAL_ADMIN_PASSWORD) {
      logger.warn('[auth bootstrap] 已创建默认 admin 账号，密码：admin123（请尽快修改）')
    } else {
      logger.warn('[auth bootstrap] 已创建默认 admin 账号，密码来自 INITIAL_ADMIN_PASSWORD')
    }
  } else {
    const row = db.prepare(`SELECT id FROM teachers WHERE is_admin = 1 ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined
    if (row) adminId = row.id
  }

  if (adminId != null) {
    const ownerAdminId = adminId
    // 存量数据 owner_teacher_id 回填：一次性迁移，只跑一次、出错不静默
    runOnceMigration('001_backfill_owner_teacher_id', '存量业务数据回填 owner_teacher_id', () => {
      for (const tbl of OWNED_TABLES) {
        db.prepare(`UPDATE ${tbl} SET owner_teacher_id = ? WHERE owner_teacher_id IS NULL`).run(ownerAdminId)
      }
    })
  }
} catch (e) {
  logger.error('[auth bootstrap] 失败：', e instanceof Error ? e.message : e)
}

// security wave4-X3：parent_reports 加 student_id（trusted 身份），用于家长端聚合查询按 ID 而非 name 匹配，
// 防跨班同名学生 IDOR。表里原本只有 student_name + owner_teacher_id，缺 student_id。
addColumnIfMissing('parent_reports', 'student_id', 'INTEGER')
db.exec(`CREATE INDEX IF NOT EXISTS idx_parent_reports_student_id ON parent_reports(student_id)`)

// 存量数据回填：报告关联了 homework_id 或 submission_id，通过它们能拿到 class_id；
// 再按 (student_name + class_id + owner_teacher_id) 在 students 表里匹配。
// 重名匹配不到的留 NULL——按 "安全优于完整" 原则，对家长端不可见。
runOnceMigration('007_backfill_parent_reports_student_id', '存量家长报告回填 student_id', () => {
  // 路径 1：通过 homework_id 找 class_id
  db.exec(`
    UPDATE parent_reports
    SET student_id = (
      SELECT s.id FROM students s
      JOIN objective_homeworks h ON h.id = parent_reports.homework_id
      WHERE s.name = parent_reports.student_name
        AND s.class_id = h.class_id
        AND (parent_reports.owner_teacher_id IS NULL OR s.owner_teacher_id = parent_reports.owner_teacher_id)
      LIMIT 1
    )
    WHERE student_id IS NULL AND homework_id IS NOT NULL AND homework_id > 0
  `)
  // 路径 2：通过 submission_id 找 class_id
  db.exec(`
    UPDATE parent_reports
    SET student_id = (
      SELECT s.id FROM students s
      JOIN objective_submissions os ON os.id = parent_reports.submission_id
      JOIN objective_homeworks h ON h.id = os.homework_id
      WHERE s.name = parent_reports.student_name
        AND s.class_id = h.class_id
        AND (parent_reports.owner_teacher_id IS NULL OR s.owner_teacher_id = parent_reports.owner_teacher_id)
      LIMIT 1
    )
    WHERE student_id IS NULL AND submission_id IS NOT NULL AND submission_id > 0
  `)
  // 路径 3：兜底——只剩 owner_teacher_id + student_name，全班级中找唯一匹配（仅当唯一时回填）
  db.exec(`
    UPDATE parent_reports
    SET student_id = (
      SELECT s.id FROM students s
      WHERE s.name = parent_reports.student_name
        AND (parent_reports.owner_teacher_id IS NULL OR s.owner_teacher_id = parent_reports.owner_teacher_id)
      GROUP BY s.name
      HAVING COUNT(*) = 1
      LIMIT 1
    )
    WHERE student_id IS NULL
  `)
})

// item 9：存量学生回填 4 位登录 PIN（login_pin 默认空串，新建学生在 API 层生成）
runOnceMigration('002_backfill_student_login_pin', '存量学生回填登录 PIN', () => {
  const rows = db.prepare(`SELECT id FROM students WHERE login_pin = '' OR login_pin IS NULL`).all() as { id: number }[]
  const upd = db.prepare(`UPDATE students SET login_pin = ? WHERE id = ?`)
  for (const r of rows) {
    upd.run(String(crypto.randomInt(1000, 10000)), r.id)
  }
})

export default db
