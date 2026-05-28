# 砺学 · AI 教培辅助系统 · 代码包

## 内容
- `src/` — 全部源代码（Next.js 14 App Router + TS + better-sqlite3 + Anthropic/OpenAI SDK）
- `scripts/` — 辅助脚本
- `db-schema.sql` — SQLite 数据库 schema（不含数据）
- `package.json` + `package-lock.json` — 依赖
- 配置文件：`next.config.js` / `tsconfig.json` / `tailwind.config.js` / `postcss.config.js`
- `.env.local.example` — 环境变量模板（真实 key 没打包）
- 各种 `*.md` — 项目说明、需求文档、教师 dogfood 日志

## 不包含
- `node_modules/` — `npm install` 重装
- `.next/` — 构建产物
- `.git/` — 历史
- `public/uploads/` — 学生上传的真实图片/PDF（隐私+体积）
- `data/app.db` — 真实学生/答题/教师数据（隐私）；用 `db-schema.sql` 重建空库
- `.env.local` — 含 AI provider API key

## 主要技术栈与外部依赖
- Next.js 14 App Router · TS · Tailwind
- better-sqlite3（本地 SQLite）
- Anthropic SDK / OpenAI SDK（封装在 `src/lib/ai-client.ts`，5min timeout + 2 retries）
- next-font/google + @fontsource/noto-sans-sc（答题卡 PDF 中文字体）
- qrcode（答题卡二维码）
- ImageMagick + libwmf（MathType 公式 wmf → png；通过 brew 装在宿主机）
- sips（macOS 内置，PDF → PNG 用于扫描）

## 主要模块
- `src/app/(teacher)/` — 教师端页面（工作台 / 数据看板 / 班级学生 / 题库 / **备课** / **客观题作业** / **答题卡** / 家长周报 / 教学报告 / 跟进任务 / 试卷导入 / 设置）
- `src/app/(teacher-auth)/teacher/` — 登录 / 注册 / 重置密码
- `src/app/s/` — 学生端（手机访问，沉浸式）
- `src/app/p/` `parent/` — 家长端
- `src/app/api/` — 全部 API
- `src/components/answer-sheet/` — 答题卡渲染组件
- `src/lib/` — 共享：db / auth / owner / answer-sheet / lesson-prep / docx-media / ai（AI 调用入口）/ ai-client（SDK 底层）/ ai-error / api-error / prompts / infer-equations 等

## 当前可用功能（V1.x 已上线）
1. 多教师登录 + 数据隔离（admin / 普通教师）
2. 班级学生管理
3. 题库（手动 / Word/PDF 上传 / AI 解析）
4. 客观题作业 + 学生答题 + AI 错因分析 + 家长周报
5. **备课** — 上传试卷/答案 → AI 流式批注 → 班级归档 → 标重点题 → AI 深度解析 → 自由笔记
6. **答题卡生成器** — 手动配置 / 文档自动识别 / 答案自动提取 / 按班级生成专属卡（带姓名/学号/QR）
7. **扫描批改** — 上传单/多张 + PDF/JPG/PNG → vision AI 自动识别 + 自动判分 → 数据看板按班级/答题卡逐题统计 + 错的具体学生
8. 学生学习中心（错题本、wrongbook AI 多轮问答、家长反馈链路、邮件通知）
9. 手机端只能进学生/家长端，教师端只电脑

## 几个关键设计决策
- AI provider 走 xiaomimimo（Anthropic API 格式 + OpenAI 兼容），主模型 `mimo-v2.5-pro`，vision 用 `mimo-v2-omni`
- MathType .wmf 公式转 .png 嵌入图片（不是让 AI "猜公式" — 经过几次惨痛迭代）
- 答题卡打印中文：next/font/google 默认子集不含 CJK，最终用 @fontsource/noto-sans-sc 加载完整中文字体让 Chrome PDF 渲染能嵌入字形
- AI 调用分两层：业务路由统一调 `src/lib/ai.ts` 的 `callAIText / callAIJson / streamAIText`（内含 JSON 容错解析）；`ai.ts` 再经 `src/lib/ai-client.ts` 取底层 SDK 客户端（5min timeout + 2 retries）。不要在路由里直接 new SDK 客户端
- API 路由错误处理：AI 类错误经 `src/lib/ai-error.ts` 的 `friendlyAIError` 翻译；通用 500 错误响应统一用 `src/lib/api-error.ts` 的 `apiError(error, logLabel, fallback?)`
