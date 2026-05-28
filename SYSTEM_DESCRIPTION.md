# 教培辅助系统 — 系统详细描述

> 最后同步：2026-05-21。规模：46 个页面路由、105 个 API 路由、35 张数据表。

## 一、项目概述

面向 K12 教培机构的 AI 辅助教学系统，包含教师端、学生端、家长端三个独立入口。核心能力：AI 解析试卷与文档、自动批改客观题、错题分析与同类练习、答题卡视觉识别、生成家长报告与教学建议。

- **项目名**：ai-grading-demo
- **技术栈**：Next.js 14 App Router + TypeScript + Tailwind CSS + SQLite (better-sqlite3)
- **AI 后端**：支持 Anthropic Claude SDK 和 OpenAI 兼容接口，通过 `ANTHROPIC_BASE_URL` 是否含 "anthropic" 自动切换；答题卡识别可单独配置视觉模型
- **数据库**：SQLite，文件 `data/app.db`，共 35 张表；首次访问自动建表 + 增量迁移（`addColumnIfMissing`）
- **教师认证**：账号密码登录（bcrypt + HttpOnly session cookie），数据按教师隔离（多租户）；学生端按班级+姓名识别；家长端按班级+姓名+6位查看码验证

---

## 二、三个入口

| 入口 | URL 前缀 | 身份验证 | 布局文件 |
|------|----------|----------|----------|
| 教师端 | `/teacher/workbench`、`/dashboard`、`/classes` 等 | 账号密码登录，`src/middleware.ts` 守卫 | `src/app/(teacher)/layout.tsx` |
| 教师登录 | `/teacher/login`、`/register`、`/forgot-password`、`/reset-password` | 无需登录 | `src/app/(teacher-auth)/` |
| 学生端 | `/s/*` | localStorage 存班级+姓名 | `src/app/s/layout.tsx` |
| 家长端 | `/p/*` | 班级+姓名+6位查看码（`/api/parent/verify`），报告分享链接免登录 | `src/app/p/layout.tsx` |
| 提交入口 | `/submit/[id]` | 公开提交链接（学生通过链接做客观题作业） | — |
| 首页 | `/` | — | 门户选择页（教师/学生/家长） |

**教师认证与数据隔离**（`src/lib/auth.ts` + `src/lib/owner.ts`）：
- 密码 bcrypt 加盐 hash；session token = 32 字节 hex，存 DB + HttpOnly cookie，有效期 7 天
- `middleware.ts` 做快速存在性+过期校验；API route 用 `getCurrentUser` 查 DB 确认账号 active
- 12 张业务表带 `owner_teacher_id`，教师只能访问自己的数据；`is_admin` 账号可透视全部
- 首次启动 `teachers` 表为空时自动创建 admin 账号（密码取 `INITIAL_ADMIN_PASSWORD`，缺省 `admin123`）
- 三个鉴权 helper：`requireTeacher()` / `requireOwnerScope()` / `requireAdmin()`

---

## 三、教师端页面

| 页面 | 路径 | 功能 |
|------|------|------|
| 工作台 | `/teacher/workbench` | 待批改、待审核报告、需关注学生、快捷操作 |
| 数据看板 | `/dashboard` | 班级/学生统计、正确率分析、错误标签分布 |
| 全局搜索 | `/search` | 跨学生/班级/作业搜索 |
| 班级管理 / 详情 | `/classes`、`/classes/[id]` | 班级增删改查、班级维度数据分析 |
| 学生管理 / 详情 | `/students`、`/students/[id]` | 学生增删改查、批改记录、作业历史、家长查看码 |
| 学生画像 | `/students/[id]/profile` | 正确率趋势、薄弱知识点、AI 诊断、教师笔记 |
| 教师端错题本 | `/students/wrongbook` | 跨学生聚合错题，含分析、练习、掌握状态 |
| 题库管理 | `/questions` | 主观题题目表（增删改查、筛选）、AI 文档导入、CSV 导出 |
| 试卷导入 | `/exam-imports`、`/exam-imports/new`、`/exam-imports/[id]` | AI 解析整卷、MathType 公式推断、衍生同类题、入库/组卷 |
| 答题卡 | `/answer-sheets`、`/answer-sheets/new`、`/answer-sheets/[id]`、`.../scan` | 配置并生成可打印答题卡、拍照/PDF 上传 AI 识别批改 |
| 备课 | `/lesson-prep`、`/lesson-prep/new`、`/lesson-prep/[id]` | 文档解析、重点题标注、AI 深度分析、教师笔记 |
| 客观题作业 / 详情 | `/objective-homeworks`、`/objective-homeworks/[id]` | 创建作业（支持从题库/试卷选题）、提交统计、逐学生结果、教师审核 |
| 作业家长报告 | `/objective-homeworks/[id]/reports` | 为某次作业批量生成家长报告 |
| 练习任务 | （入口在工作台/学生详情）`/api/practice-tasks` | 按薄弱知识点派题、进度追踪、终测闭环 |
| 家长周报列表 / 详情 | `/parent-reports`、`/parent-reports/[id]` | 编辑 AI 草稿、定稿、邮件送达、家长反馈回路 |
| 批量打印 | `/parent-reports/batch-print` | 打印优化的多报告排版 |
| 报告模板 | `/report-templates` | 管理 AI 提示词模板（语气、风格） |
| 跟进任务 | `/follow-up-tasks` | 查看/筛选/更新 AI 生成的跟进任务 |
| 教学报告 / 详情 | `/class-teaching-reports`、`/class-teaching-reports/[id]` | AI 生成班级教学改进建议 |
| 设置 | `/settings` | 班级活跃状态/数据归档、数据备份恢复 |

---

## 四、学生端页面（`/s/*`）

| 页面 | 路径 | 功能 |
|------|------|------|
| 登录 | `/s` | 选择班级 + 输入姓名，存入 localStorage |
| 学习中心 | `/s/dashboard` | 待完成/已完成/已过期作业、错题本摘要、今日复习任务、知识点掌握度 |
| 答题 | `/s/homework/[id]` | 四阶段流程：开始→答题→确认→结果；草稿自动保存恢复；提交后 AI 批改 + 错题分析 |
| 练习任务 | `/s/practice/[id]` | 专项练习逐题作答、AI 答疑、终测 |
| 错题本 | `/s/wrongbook` | 浏览错题、AI 分析、就地生成并完成同类练习、掌握状态追踪 |

---

## 五、家长端页面（`/p/*`）

| 页面 | 路径 | 功能 |
|------|------|------|
| 登录 | `/p` | 班级 + 学生姓名 + 6位查看码 |
| 学习档案 | `/p/dashboard` | 30天学习概览、薄弱知识点、错题补救进度、报告列表、老师建议 |
| 报告查看 | `/p/report/[token]` | 通过分享链接查看单份家长报告（免登录） |
| 学习画像 | `/p/student-profile` | 正确率趋势、薄弱知识点、练习完成率、掌握状态分布 |

---

## 六、API 接口（105 个）

按模块分组（方法见各 route.ts）：

| 模块 | 路由前缀 | 说明 |
|------|----------|------|
| 认证 | `/api/auth/*` | login / logout / register / me / change-password / forgot-password / reset-password |
| 班级 / 学生 | `/api/classes*`、`/api/students*` | CRUD |
| 题库 | `/api/questions*` | CRUD、import / import-document（AI 文档导入）、ai-generate、batch-import、export |
| 试卷导入 | `/api/exam-imports*` | 上传、parse（SSE 流式解析）、infer-equations、generate（衍生同类题） |
| 衍生题 | `/api/generated-questions/*` | save-to-bank、create-homework、add-to-homework |
| 导入题 | `/api/imported-questions/[id]` | 单题更新 |
| 客观题作业 | `/api/objective-homeworks*` | CRUD、submit、results、duplicate、generate-reports、import-document |
| 客观题提交 | `/api/objective-submissions/[id]/*` | review、review-package、error-reason |
| 答题卡 | `/api/answer-sheets*` | CRUD、scan（AI 视觉识别）、stats、parse-answers、parse-document |
| 备课 | `/api/lesson-preps*`、`/api/lesson-prep/parse` | CRUD、deep-analysis、文档解析（SSE） |
| 练习任务 | `/api/practice-tasks*`、`/api/student/practice-tasks/*` | CRUD、attempts、from-answer-sheet、submit、ai-chat、finaltest、retake |
| 家长报告 | `/api/parent-reports*` | CRUD、weekly、reply、resend-email、by-token（公开访问 + ack/feedback） |
| 报告模板 | `/api/report-templates*` | CRUD |
| 教学报告 / 跟进任务 | `/api/class-teaching-reports*`、`/api/follow-up-tasks*` | 列表、generate、regenerate、更新 |
| 学生画像 | `/api/student-profile*` | 数据聚合、ai-summary、save-ai-summary |
| 教师工作台 | `/api/teacher/*` | workbench、student-profile/generate-suggestion、notes |
| 学生端专用 | `/api/student/*` | homeworks、submissions、learning-center、wrongbook、wrong-analysis（含 chat）、generate-practice、submit-practice |
| 家长端专用 | `/api/parent/*` | verify、reports、learning-archive |
| 数据管理 | `/api/backup/*`、`/api/data/*` | JSON 备份/恢复、SQLite 下载、CSV 导出、清理 |
| 管理 | `/api/admin/*` | archive（数据归档）、repair-questions |
| 看板 | `/api/dashboard` | 看板聚合数据 |

> 旧版「单题批改」接口（`/api/grade`、`/api/records*`、`/api/review-packages` 等）已于 2026-05 移除，
> 能力由「客观题作业」体系取代。`grading_records` 等旧表保留但不再写入。

---

## 七、数据库表（35 张）

### 7.1 账号与会话
| 表 | 说明 |
|----|------|
| `teachers` | 教师账号（username, password_hash, email, is_admin, status） |
| `teacher_sessions` | 登录会话（token, expires_at） |
| `password_reset_tokens` | 找回密码 token（一次性，1 小时有效） |

### 7.2 班级 / 学生 / 题库
| 表 | 说明 |
|----|------|
| `classes` | 班级（name, subject, grade, description, archived） |
| `students` | 学生（name, class_id, parent_view_code 6位, parent_email） |
| `questions` | 主观题题库（subject, grade, knowledge_point, difficulty, status） |
| `student_notes` | 教师笔记 |
| `student_ai_profiles` | AI 学生诊断（parent_summary, teacher_suggestion, priority_knowledge_points, next_actions） |
| `error_reason_tags` | 错误原因标签（预置 8 个，见第九节） |

### 7.3 试卷导入
| 表 | 说明 |
|----|------|
| `exam_imports` | 上传的试卷（file_*, subject, grade, raw_text, status, images_*） |
| `imported_questions` | 从试卷解析出的题目（question_type, options, standard_answer, is_selected） |
| `generated_similar_questions` | AI 衍生的同类题（source_imported_question_id, status） |

### 7.4 客观题作业系统
| 表 | 说明 |
|----|------|
| `objective_homeworks` | 客观题作业（title, class_id, status, deadline） |
| `objective_questions` | 客观题（question_type=choice/blank, options, standard_answer, acceptable_answers） |
| `objective_submissions` | 学生提交（student_name, total_score, max_score） |
| `objective_answers` | 逐题答案（student_answer, is_correct, score, 教师复核字段） |
| `objective_review_packages` | 客观题复习包（correction_task, same_type/variant/retest） |

### 7.5 错题分析与练习
| 表 | 说明 |
|----|------|
| `wrong_question_analyses` | AI 错题分析（test_point, mistake_reason, study_suggestion, 错因字段, viewed_at） |
| `wrong_question_chat` | 错题 AI 多轮答疑对话（answer_id, role, content） |
| `practice_questions` | AI 生成的同类练习题 |
| `practice_attempts` | 学生练习记录（3 次作答 + correct_count） |
| `practice_tasks` | 专项练习任务（knowledge_points, items_json, finaltest, pass_threshold） |
| `practice_task_progress` | 每个（任务×学生）进度（current_index, finaltest_score/passed, status） |
| `practice_task_attempts` | 练习任务每次答题（phase=practice/final, ai_explanation） |

### 7.6 答题卡
| 表 | 说明 |
|----|------|
| `answer_sheets` | 答题卡模板（template_id, config_json, 可打印） |
| `answer_sheet_scans` | 扫描批改记录（photo_path, recognized_answers, score, status） |

### 7.7 备课
| 表 | 说明 |
|----|------|
| `lesson_preps` | 备课记录（items_json 含 is_key/deep_analysis, answer_key_json, teacher_notes） |

### 7.8 报告与任务
| 表 | 说明 |
|----|------|
| `parent_reports` | 家长报告（ai_draft, final_content, status=draft/finalized/sent, report_type, share_token, 家长反馈 5 列, 邮件送达 4 列） |
| `report_templates` | 报告模板（预置 3 个，tone, prompt_text） |
| `class_teaching_reports` | 班级教学报告（report_scope, ai_result_json, content, status） |
| `follow_up_tasks` | 跟进任务（task_type, priority, status, due_date） |

### 7.9 旧版遗留（保留不写入）
`grading_records`、`review_packages`、`homeworks`、`homework_submissions` —— 旧「主观题单题批改」体系的表，新流程不再使用，保留以兼容存量数据。

---

## 八、核心 lib 文件（`src/lib`）

| 文件 | 职责 |
|------|------|
| `db.ts` | SQLite 实例、建表、`addColumnIfMissing` 增量迁移、预置数据、admin bootstrap |
| `auth.ts` | 教师鉴权核心：bcrypt、session token、`getCurrentUser` / `getSessionFromRequest` |
| `owner.ts` | 数据隔离 scope：`requireTeacher` / `requireOwnerScope` / `requireAdmin` / `isOwnedBy` |
| `ai.ts` | AI 调用封装：`callAIText` / `callAIJson` / `streamAIText`，re-export ai-json |
| `ai-client.ts` | Anthropic / OpenAI 客户端构建与 SDK 切换 |
| `ai-json.ts` | `parseAIJson`、`parseMarkdownReport`（清洗 AI 输出，从 ai.ts 解耦） |
| `ai-error.ts` | `friendlyAIError`：把 SDK / 网络 / 鉴权错误翻译成友好中文 |
| `api-error.ts` | `apiError()` 统一 API 错误响应 |
| `logger.ts` | 结构化日志（取代散落的 console.*） |
| `prompts.ts` | 所有 AI 提示词构建函数 |
| `mail.ts` | Resend 邮件发送（家长报告送达通知） |
| `docx-media.ts` | DOCX/PDF 文本与内嵌图片提取 |
| `infer-equations.ts` | MathType 公式占位符推断还原 |
| `image-size.ts` | 不依赖第三方包读取 PNG/JPEG/GIF 像素尺寸 |
| `practice-task.ts` / `answer-sheet.ts` / `lesson-prep.ts` / `draft.ts` | 各业务模块的类型定义与纯函数 |

---

## 九、错误原因标签（预置 8 个）

| 标签 | 说明 |
|------|------|
| 概念不清 | 对定义、公式、规则等基础概念理解不透彻 |
| 方法不会 | 不知道该用什么方法或步骤来解题 |
| 审题失误 | 遗漏条件、看错关键词、误解题意 |
| 计算错误 | 计算过程中的算术或运算错误 |
| 记忆不牢 | 学过但遗忘，知识点记忆不牢固 |
| 迁移失败 | 原题会做，但变式题或新情境不会灵活运用 |
| 粗心习惯 | 抄错数字、看错选项等粗心大意 |
| 表达不规范 | 解题过程或答案表述不规范 |

---

## 十、页面风格约定

- **教师端**：白色背景、灰色边框卡片、顶部蓝色导航栏、Tailwind CSS
- **学生端**：移动端优先、圆角卡片、蓝色主色调、行动导向
- **家长端**：移动端优先、圆角卡片、绿色主色调、温和专业
- **共享 UI 组件**：`src/components/`（`ui/` 通用组件、`teacher/`、`mobile/`、`answer-sheet/`）；早期页面仍有内联 UI
- **响应式**：Tailwind `max-w-lg mx-auto` 限制内容宽度

---

## 十一、AI 调用方式

```typescript
// 统一走 src/lib/ai.ts，由 ai-client.ts 按 baseURL 自动切换 SDK
import { callAIText, callAIJson, streamAIText } from '@/lib/ai'
// baseURL 含 "anthropic" → Anthropic SDK；否则 → OpenAI 兼容接口
```

环境变量：
- `ANTHROPIC_API_KEY` — API 密钥
- `ANTHROPIC_BASE_URL` — 接口地址（决定用哪个 SDK）
- `ANTHROPIC_MODEL` — 主模型名（如 mimo-v2.5-pro）
- `ANTHROPIC_VISION_BASE_URL` / `ANTHROPIC_VISION_MODEL` — 答题卡识别的视觉模型（可选）
- `RESEND_API_KEY` / `MAIL_FROM` — 家长报告邮件（可选）
- `APP_URL` / `NEXT_PUBLIC_APP_URL` — 报告分享链接地址
- `INITIAL_ADMIN_PASSWORD` — 首个 admin 账号初始密码

**错误处理约定**：所有 AI 路由的 catch 块用 `friendlyAIError(err)` 翻译错误，禁止把 SDK 原始报错直接返回前端。

---

## 十二、当前未实现 / 待完善

1. 无手机号验证码、无微信授权登录
2. 无学生排名、无班级横向对比
3. 无社交功能
4. 数据隔离为按教师归档（`archived` 字段），无独立的「学期」维度（见 TEACHER_DOGFOOD_LOG P1-B）
5. 学生端 / 家长端无独立底部导航
6. 无 PWA 或离线支持
7. 无消息推送（仅家长报告邮件通知）
8. 前端技术债：页面多为 `'use client'`，无统一数据层；部分大页面待拆分（见技术债 TD-4 / TD-5）
