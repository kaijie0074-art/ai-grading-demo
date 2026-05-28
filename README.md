# AI 教培辅助系统

面向 K12 教培机构的 AI 辅助教学系统。覆盖**教师 / 学生 / 家长**三个独立入口，核心能力是用 AI 把"出题 → 批改 → 错题分析 → 练习 → 报告"整条教学链路自动化。

> 内部项目代号 `ai-grading-demo`。当前规模：46 个页面路由、105 个 API 路由、35 张数据表。

## 技术栈

- **Next.js 14**（App Router）+ **TypeScript**
- **Tailwind CSS**（无第三方 UI 库，组件自建于 `src/components`）
- **SQLite**（better-sqlite3），数据库文件 `data/app.db`
- **AI 后端**：Anthropic Claude SDK 与 OpenAI 兼容接口，按 `ANTHROPIC_BASE_URL` 自动切换
- **邮件**：Resend（家长报告送达通知）
- **测试**：Vitest

## 三个入口

| 入口 | URL 前缀 | 身份验证 |
|------|----------|----------|
| 教师端 | `/teacher/workbench`、`/dashboard`、`/classes` … | 账号密码登录（bcrypt + session cookie），数据按教师隔离 |
| 学生端 | `/s/*` | 班级 + 姓名识别，localStorage 保存 |
| 家长端 | `/p/*` | 班级 + 姓名 + 6 位查看码，或免登录分享链接 |
| 门户首页 | `/` | 教师 / 学生 / 家长入口选择 |

教师端为多租户：每个教师只能看自己的班级、学生、题库、作业、报告；`is_admin` 账号可透视全部。鉴权与数据隔离见 `src/lib/auth.ts` 与 `src/lib/owner.ts`，路由守卫见 `src/middleware.ts`。

## 核心功能

**教师端**
- 账号体系：注册 / 登录 / 找回密码 / 重置密码 / 改密码
- 工作台：待批改、待审核报告、需关注学生、全局搜索
- 数据看板：班级 / 学生统计、正确率、错因分布、薄弱知识点排名
- 班级 / 学生管理、学生画像（正确率趋势、AI 诊断、教师笔记）
- 题库管理：主观题增删改查、AI 从 PDF/DOCX 导入、CSV 导入导出
- 试卷导入：AI 解析整卷、MathType 公式推断、衍生同类题、一键入库/组卷
- 答题卡扫描：拍照 / PDF 上传，AI 视觉识别作答
- 备课：文档解析 + AI 深度分析
- 客观题作业：创建（支持从题库 / 试卷选题）、提交、批改、逐学生结果
- 练习任务：派发针对性练习，含 AI 答疑、终测、重做
- 家长周报：AI 草稿 → 教师定稿 → 邮件送达 → 家长反馈回路
- 班级教学报告、跟进任务、报告模板、数据备份

**学生端**：学习中心、做作业（四阶段 + 草稿恢复）、练习任务、错题本（AI 分析 + 同类练习）

**家长端**：30 天学习档案、报告查看（分享链接免登录）、学习画像

## 快速开始

### 1. 安装依赖

```bash
npm install --legacy-peer-deps
# 网络慢可用国内镜像：
npm install --legacy-peer-deps --registry https://registry.npmmirror.com
```

### 2. 配置环境变量

复制 `.env.local.example` 为 `.env.local` 并填入：

```bash
cp .env.local.example .env.local
```

| 变量 | 说明 | 必填 |
|------|------|------|
| `ANTHROPIC_API_KEY` | AI 服务密钥 | 是（缺失时 AI 功能不可用） |
| `ANTHROPIC_BASE_URL` | 接口地址。**含 "anthropic" 用 Claude SDK，否则用 OpenAI 兼容格式** | 是 |
| `ANTHROPIC_MODEL` | 模型名（如 `mimo-v2.5-pro`） | 是 |
| `ANTHROPIC_VISION_BASE_URL` / `ANTHROPIC_VISION_MODEL` | 答题卡识别用的视觉模型（缺省回退到主模型） | 否 |
| `RESEND_API_KEY` | 家长报告邮件发送（Resend） | 否 |
| `MAIL_FROM` | 发件人地址 | 否 |
| `APP_URL` / `NEXT_PUBLIC_APP_URL` | 站点地址，用于报告分享链接 | 否 |
| `INITIAL_ADMIN_PASSWORD` | 首个 admin 账号初始密码 | 否 |

### 3. 启动

```bash
npm run dev      # 开发，http://localhost:3000
npm run build    # 生产构建
npm start        # 生产运行
npm test         # Vitest 单元测试
```

数据库在首次访问时自动建表并增量迁移，无需手动初始化。

## 项目结构

```
ai-grading-demo/
├── data/app.db                 # SQLite 数据库（自动生成）
├── src/
│   ├── middleware.ts           # 教师端路由鉴权
│   ├── components/             # 自建 UI 组件（ui / teacher / mobile / answer-sheet）
│   ├── lib/                    # 核心逻辑层（见下）
│   └── app/
│       ├── (teacher)/          # 教师端页面（需登录）
│       ├── (teacher-auth)/     # 教师端登录/注册/找回密码
│       ├── s/                  # 学生端页面
│       ├── p/                  # 家长端页面
│       └── api/                # 105 个 API 路由
```

核心 `src/lib`：

| 文件 | 职责 |
|------|------|
| `db.ts` | SQLite 实例、建表、增量迁移 |
| `auth.ts` / `owner.ts` | 教师鉴权、session、数据隔离 scope |
| `ai.ts` / `ai-client.ts` / `ai-json.ts` | AI 调用封装、SDK 切换、JSON 清洗 |
| `ai-error.ts` | AI 底层错误翻译成友好中文文案 |
| `api-error.ts` / `logger.ts` | 统一 API 错误响应、结构化日志 |
| `prompts.ts` | 所有 AI 提示词构建函数 |
| `mail.ts` | Resend 邮件发送 |
| `docx-media.ts` / `infer-equations.ts` / `image-size.ts` | 文档 / 公式 / 图片解析 |
| `practice-task.ts` / `answer-sheet.ts` / `lesson-prep.ts` / `draft.ts` | 各业务模块的类型与纯函数 |

## 测试与验证闸门

```bash
npm test               # Vitest（单元测试，覆盖无 DB 依赖的纯函数）
npx tsc --noEmit       # 类型检查
npm run build          # 生产构建
```

提交前的验证闸门 = `tsc --noEmit` + `npm run build` 均通过；新增测试放在 `src/lib/*.test.ts`。

## 文档

- `SYSTEM_DESCRIPTION.md` — 系统详细描述（页面 / API / 数据表逐项说明）
- `TEACHER_DOGFOOD_LOG.md` — 教师视角实测日志与痛点跟踪
- `CLAUDE.md` — 协作规则
