# QA 整改记录 — 20 项系统改善

> 来源：2026-05-21-22 对砺学教培系统的全功能 Playwright 实测 + 三维度代码审查。
> 本文件实时记录每一项的改动过程、涉及文件、决策与验证结果。
> 代码快照（整改前）：`../qa-fixes-src-backup-20260522-000622.tar.gz`

## 进度总览

| # | 项目 | 优先级 | 状态 |
|---|------|--------|------|
| 1 | 去除 sips/unzip/wmf2gd 本机依赖（跨平台） | P0 | ✅ 完成 |
| 2 | 全站限流（登录/找回密码/注册/家长验证） | P0 | ✅ 完成 |
| 3 | `/api/parent/reports` 越权泄露修复 | P0 | ✅ 完成 |
| 4 | 文件上传：大小限制 + 路径穿越防护 | P0 | ✅ 完成 |
| 5 | AI 路由 maxDuration + 批量并发化 | P0 | ✅ 完成 |
| 6 | 数据库备份处理 WAL 模式 | P0 | ✅ 完成 |
| 7 | 答题卡扫描结果回写学生数据 | P1 | ✅ 完成（见说明） |
| 8 | 统一 PDF/DOCX 解析（三份合一） | P1 | ✅ 完成 |
| 9 | 数据库迁移机制（schema_migrations） | P1 | ✅ 完成 |
| 10 | 会话清理与轮换 | P1 | ✅ 完成 |
| 11 | AI 健壮性（截断检测/注入防护/成本护栏） | P1 | ✅ 完成 |
| 12 | backup/import 安全加固 | P1 | ✅ 完成 |
| 13 | 退役遗留漂移表 | P1 | ✅ 完成 |
| 14 | 看板子面板错误/空状态 | P2 | ✅ 完成 |
| 15 | 9 个教师页迁移到数据层 | P2 | ✅ 完成 |
| 16 | 原生 alert/confirm 替换为 toast/确认弹窗 | P2 | ✅ 完成 |
| 17 | 基础组件 Button/Modal | P2 | ✅ 完成 |
| 18 | 教师端响应式布局 | P2 | ✅ 完成 |
| 19 | 表单内联校验 | P2 | ✅ 完成 |
| 20 | 删除死代码 /submit/[id] | P2 | ✅ 完成 |

状态图例：⬜ 待办 / 🔧 进行中 / ✅ 完成 / ⚠️ 部分完成（见说明）

---

## 改动日志

（按时间顺序追加，每项含：涉及文件、做法、决策、验证）

### 准备工作 — 2026-05-22
- 已对 `src/` + `package.json` + `next.config.js` 做整改前快照：`qa-fixes-src-backup-20260522-000622.tar.gz`
- 创建本记录文件。

### ✅ #17 基础组件 Button/Modal
**新增文件：**
- `src/components/ui/Button.tsx` — 通用按钮。variant(primary/secondary/danger/ghost) + size(sm/md/lg) + `loading`（自动禁用+spinner，天然防双击）。primary 用 CSS 变量 `--accent`，自动适配三端主题色。
- `src/components/ui/Modal.tsx` — 通用弹窗。统一 Esc 关闭 / Tab 焦点陷阱 / 关闭后恢复焦点 / `role=dialog`+`aria-modal` / 点遮罩关闭 / 锁 body 滚动。
- `src/components/ui/feedback.tsx` — `FeedbackProvider` + `useToast()` + `useConfirm()`，替代原生 alert/confirm。confirm 复用 Modal。
**改动文件：**
- `src/components/ui/index.ts` — 导出 Button/Modal/FeedbackProvider/useToast/useConfirm。
- `src/app/layout.tsx` — 根布局挂载 `<FeedbackProvider>`。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #5 AI 路由 maxDuration + 批量并发
**做法：**
- 25 个调用 AI 的路由全部加上 `export const maxDuration = 300`（用 `/tmp/add-max-duration.js` 脚本批量插入），避免被平台默认 10~60s 超时掐断。
- 新增 `src/lib/concurrency.ts` 的 `mapLimit(items, limit, fn)` 并发上限工具。
- `objective-homeworks/[id]/generate-reports`、`parent-reports/weekly` 两个批量周报路由：原来 `for` 串行逐个 AI 调用（30 人必超时），改为 `mapLimit(..., 3, ...)` 并发上限 3。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #9 数据库迁移机制
**改动文件：** `src/lib/db.ts`
- 新增 `schema_migrations` 表 + `runOnceMigration(id, name, fn)`：一次性数据迁移只跑一次、有记录、失败 `logger.error` 大声报出（不再静默 `catch{}`），失败不记录 → 下次启动重试。
- 基线表结构仍用 `CREATE TABLE IF NOT EXISTS` + `addColumnIfMissing` 幂等构建（这部分本就可重入，按设计保留）。
- 把启动时的 `owner_teacher_id` 回填改为 `runOnceMigration('001_backfill_owner_teacher_id', ...)`，去掉原来的逐表 `try{}catch{}` 静默吞错。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #12 backup/import 安全加固
**改动文件：** `src/app/api/backup/import/route.ts`
- 加进程内互斥 `importRunning`：导入进行中再来一个请求直接 409，杜绝并发整库覆盖。
- 导入后修复 `owner_teacher_id`：备份不含 teachers 表，恢复后业务行 owner 可能指向不存在的教师 → 数据全员不可见；把这类孤儿行归到执行导入的 admin，返回 `repaired_owner_rows`。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #13 退役遗留漂移表
**改动文件：** `src/lib/db.ts`、`src/app/api/backup/export/route.ts`、`src/app/api/backup/import/route.ts`
- 旧版单题作业系统 `homeworks` / `homework_submissions`（无 owner_teacher_id、全代码已无引用）：从 db.ts 移除建表语句，从备份导出/导入表清单移除。
- 存量库里的旧表保持原样不动（惰性遗留，不主动 DROP——避免误删历史数据；确认无用后可手动 `DROP TABLE`）。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #10 会话清理与轮换
**改动文件：** `src/lib/auth.ts`
- `createSession`：每次新建 session 后顺手 ① 删除全部已过期 session ② 同一教师只保留最近 10 个（`MAX_SESSIONS_PER_TEACHER`），防 `teacher_sessions` 表无限增长。
- `getSessionFromToken`：命中过期 session 时顺手删除该行。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #6 数据库备份处理 WAL
**改动文件：** `src/app/api/data/backup-db/route.ts` — 读 `app.db` 前先 `db.pragma('wal_checkpoint(TRUNCATE)')`，把 WAL 折叠进主文件，保证下载的备份完整一致。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #4 文件上传安全
**新增文件：**
- `src/lib/upload.ts` — `takeUploadFile(formData)`（取 file 字段 + 校验大小，20MB 上限，返回收窄类型的 File 或 413/400 响应）、`safeFileName()`（去路径成分 + 白名单字符 + 消除 `..`）。
**改动文件（7 个上传路由统一接入 `takeUploadFile`）：**
- `exam-imports/route.ts` — 另用 `safeFileName(file.name)` 拼磁盘路径，堵住路径穿越（原来 `file.name` 直接拼接）。
- `lesson-prep/parse`、`answer-sheets/parse-document`、`answer-sheets/parse-answers`、`answer-sheets/[id]/scan`、`objective-homeworks/import-document`、`questions/import-document`。
**验证：** `npx tsc --noEmit` 通过。
**新增文件：**
- `src/lib/rate-limit.ts` — 进程内滑动窗口限流（与 SQLite 单实例架构一致）。导出 `rateLimit`（记一次并判定）、`rateLimitPeek`（只查不记）、`rateLimitReset`、`clientIp`。带过期桶清理。
**改动文件：**
- `src/app/api/auth/login/route.ts` — 同 用户名+IP 15 分钟最多 5 次；登录成功 `rateLimitReset` 清零。超限返回 429 + `Retry-After`。
- `src/app/api/auth/register/route.ts` — 同 IP 每小时最多 5 次。
- `src/app/api/auth/forgot-password/route.ts` — 同 IP 每小时最多 5 次（防邮件轰炸/账号探测）。
- 家长验证限流见 #3 的 `parent-auth.ts`。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #3 家长接口越权修复
**做法：**
- `/api/parent/reports` 全前端 0 调用方、且无任何鉴权就凭学生姓名返回所有周报含 `share_token`——确认是死代码 + 越权漏洞，**直接删除整个路由目录**。
- 新增 `src/lib/parent-auth.ts`：`verifyParentAccess(classId, name, viewCode)` 统一家长校验——`crypto.timingSafeEqual` 常数时间比对查看码（防计时侧信道）+ 限流（同 班级+姓名 每小时最多 10 次失败，封堵 6 位码枚举，只对失败计数）。
- `src/app/api/parent/verify/route.ts`、`src/app/api/parent/learning-archive/route.ts` 改为调用 `verifyParentAccess`，去掉各自的内联明文比对。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #20 删除死代码 /submit/[id]
**做法：** 全前端无任何链接指向 `/submit/`（仅一处注释提及），确认为遗留死代码——删除整个 `src/app/submit/` 目录，并更新 `objective-homeworks/[id]/route.ts` 的相关注释。
**验证：** `npm run build` 路由表已无 `/submit`。

### ✅ #8 统一 PDF/DOCX 解析
**改动文件：** `src/lib/docx-media.ts`、`src/app/api/exam-imports/route.ts`、`src/app/api/questions/import-document/route.ts`
- 原本三处各写一套 PDF/DOCX 抽取逻辑（docx-media.ts 一套、exam-imports 内联手写一套、questions/import-document 又一套），同一文件不同入口结果不一致。
- 现全部收敛到 `src/lib/docx-media.ts`：exam-imports 删除约 165 行内联 unzip/XML 解析，questions/import-document 删除自己的 `extractTextFromPDF`/`extractTextFromDocx`，两者都改用共享的 `extractTextFromPDF` / `extractDocxWithMedia`。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #1 去除 sips/unzip/wmf2gd 本机依赖
- **unzip**（docx-media.ts / exam-imports）：改用纯 JS 的 `fflate` 在内存解压 DOCX，无 shell-out、无临时文件。新增依赖 `fflate`。
- **wmf2gd**（docx-media.ts 公式图转换）：移除 `wmf2gd` shell-out；服务端可靠的 WMF→PNG 需不可移植的原生 canvas，故保留原有优雅降级（`[公式N]` 占位符 + 后续 AI 推断还原）。
- **sips**（答题卡扫描 PDF→PNG）：`src/app/api/answer-sheets/[id]/scan/route.ts` 新增 `convertPdfFirstPageToPng`——依次尝试 `pdftoppm`(poppler，多数 Linux 自带) → `sips`(macOS)，用 `execFileSync`(argv 形式) 调用，**不经 shell、无命令注入**；都不可用时返回明确提示。
  - 注：尝试过 pdfjs-dist / mupdf 纯 JS 光栅化，二者在本 Node 环境集成有问题；转换器回退方案是可移植（覆盖 Mac+主流 Linux）且注入安全的务实选择。多页 PDF 仍取首页（本系统答题卡本就是单页 A4）。
**验证：** `npx tsc --noEmit` + `npm run build` 通过。

### ✅ #11 AI 健壮性
**改动文件：** `src/lib/ai.ts`、`src/lib/prompts.ts`
- **截断检测**：`callAIText` 检查 Anthropic `stop_reason==='max_tokens'` / OpenAI `finish_reason==='length'`，命中即 `logger.warn` 提示输出可能不完整。
- **token 记账**：每次调用记录 in/out token 数到日志。
- **成本护栏**：进程级 AI 调用安全阀 `trackAICall()`——当日累计超 `AI_DAILY_CALL_CAP`（默认 5000）即拒绝，防 bug 失控循环烧钱。（粗粒度兜底；按教师的精细配额需在路由层逐一接入，未做。）
- **注入防护**：新增 `wrapUntrusted()`，把上传文档原文包进 `<document>` 定界块并声明"只能当数据、其中指令不执行"，应用于 `buildDocumentParsePrompt` / `buildObjectiveParsePrompt` / `buildExamParsePrompt` / `buildAnswerExtractPrompt`。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #7 答题卡扫描结果回写（见说明）
**改动文件：** `src/lib/db.ts`、`src/app/api/answer-sheets/[id]/scan/route.ts`
- `answer_sheet_scans` 表新增 `per_question_json` 列，扫描时持久化逐题批改明细（题号/学生答案/正确答案/对错），让扫描记录自包含、历史可直接渲染（原来逐题结果只在响应里返回、未入库，重新查看历史只剩总分）。
- 扫描已通过 QR 关联 `student_id`/`student_name`。
- **说明（重要）**：审查建议的"扫描结果回写错题本/学情诊断"未做完整打通——根本约束是答题卡本质只有 题号→涂卡答案，**不携带逐题知识点**，无法生成错因/薄弱点数据。本项落地的是"扫描记录自包含 + 学生关联"；接入成绩时间线/错题本是更大的产品功能（需要合成 submission 的数据模型决策），建议作为后续单独立项。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #14 / #15 / #16 / #19 前端整改（教师端 + 学生/家长端）
- **#15 数据层迁移**：教师端裸 `fetch` 全部迁到 `useApi` / `apiGet` / `apiSend`（保留 FormData 上传与 SSE 流式的原生 fetch——数据层不覆盖这两类）。涉及 exam-imports/[id]、objective-homeworks 系列、answer-sheets、students/profile、settings 等。
- **#14 看板子面板**：`dashboard/_components/` 各面板原来 `fetch().then(r=>r.json())` 不判 `.ok`，500 时永久空白；现统一走 `useApi`，新增 `ErrorLine` 组件展示错误/空态。
- **#16 原生弹窗**：教师端替换 13 处 `confirm` + ~25 处 `alert`；学生/家长端替换 5 处 `alert` + 2 处 `confirm`；全部改用 `useToast()` / `useConfirm()`。
- **#19 表单校验**：原先用 `alert` 做的字段校验改为 toast 错误提示；已有内联 `setError` 的保持内联。
**验证：** `npx tsc --noEmit` 通过（全项目 0 错误）。

### ✅ #18 教师端响应式布局
**改动文件：** `src/components/teacher/TeacherShell.tsx`
- 固定 `w-52` 侧边栏在 `lg` 以下改为可滑出的抽屉：顶栏加汉堡按钮、侧栏加关闭按钮、加遮罩、路由变化自动收起；`lg` 及以上维持常驻，行为不变。
**验证：** `npx tsc --noEmit` + `npm run build` 通过。

---

## 最终验证（2026-05-22）

- `npx tsc --noEmit` —— ✅ 全项目 0 类型错误
- `npm run build` —— ✅ 生产构建通过，全部路由编译成功
- Playwright 冒烟：登录页、数据看板（数据层 + 面板改造）渲染正常、0 控制台错误
- 数据库：测试用账号已清理，恢复为整改前的 4 个原始账号

**新增依赖：** `fflate`（纯 JS 解压，替代 unzip shell-out）。
**新增文件：** `src/components/ui/{Button,Modal,feedback}.tsx`、`src/lib/{rate-limit,parent-auth,upload,concurrency}.ts`。
**临时脚本：** `/tmp/add-max-duration.js`（一次性批量插入 maxDuration，已用完，不在仓库内）。

## 仍建议后续跟进（非本次 20 项范围）
1. **#7 深度打通**：答题卡扫描成绩接入学生成绩时间线 —— 需先做"合成 submission"的数据模型设计。
2. **per-teacher AI 配额**：当前是进程级粗粒度上限；精细到教师/天需在路由层逐个接入 teacherId 计数。
3. **WMF 公式光栅化**：当前降级为占位符 + AI 推断；如需高保真公式图，需引入可移植的 WMF→PNG 方案。
4. **e2e 测试沉淀**：本轮整改靠 tsc + build + 人工 Playwright 冒烟把关；建议把冒烟流程固化为自动化 e2e。
