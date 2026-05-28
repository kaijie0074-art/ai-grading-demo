# 教培辅助系统 · 下一阶段功能需求

> 给 AI 协作者（Claude Code / Cursor）的迭代提示词。请先阅读 `SYSTEM_DESCRIPTION.md`（系统架构）、`CLAUDE.md`（工作规则）、`map.html`（项目地图），再按本文档推进。

---

## 一、背景

前端 UI 重构（A-E 五组）已完成，三端视觉与设计稿一致、共享组件齐全、数据看板和报告流程能跑通。但从**实际使用旅程**看，仍有几处明显的体验断点：

| 断点 | 现状 | 影响 |
|---|---|---|
| **报告送达** | 教师审完家长周报后只能手动复制链接给家长，没有自动通知 | AI 起草→教师审→家长收 的流水线断在最后一步 |
| **答题中断** | 学生答题中途关页面、断网、刷新，已填答案全部丢失 | 长作业体验灾难，不敢离开页面 |
| **AI 答疑一次性** | 错题 AI 分析只能生成一次，看不懂只能再生成一次（同样的内容） | AI 的辅导潜力没释放 |
| **家长只读** | 家长看完报告无任何回应通道，老师不知道家长是否看了、有没有疑问 | 家校沟通单向 |

本文档定义这 4 个功能的需求与实现边界。

---

## 二、优先级

按"刚需程度 × 实施成本"排：

- **P0（一晚上能做完，刚需）**：① 学生答题草稿保存
- **P1（中等成本，高频价值）**：② AI 错题多轮答疑、③ 家长端反馈通道
- **P2（成本高，需选外部渠道）**：④ 报告送达通知系统

推荐按 P0 → P1 → P2 推进，每完成一项重启 dev server 验证。

---

## 三、需求详情

### ① 学生答题草稿自动保存（P0）

#### 用户痛点
学生在 `/s/homework/[id]` 答题时，**没有任何持久化**：选项点击只存在 React state 里，关页面/刷新/网络断 → 答案全没。一份 20 题的填空作业写到一半丢了，体验非常差。

#### 用户故事
- 作为学生，我希望每次填完一道题，答案就自动保存到本地（不需要点保存）
- 我希望刷新页面后能从离开的那道题继续答，已填的答案还在
- 我希望提交成功后，本地草稿自动清空，下次进作业是干净状态
- 我希望切换设备能继承草稿（这条可选，做云端同步成本陡增，可暂不做）

#### 功能需求
1. 在 `/s/homework/[id]` answer phase，每次 `setAnswers` / `setPracticeAnswers` 后 debounce 500ms 写入 `localStorage`，key 形如 `draft:hw:{id}:{studentName}`
2. 进入 answer phase 时尝试从 localStorage 读取草稿，prompt 用户"检测到上次未完成的答题（X/Y 题），是否继续？"（按钮：继续 / 放弃）
3. 提交成功后立即清除草稿 key
4. 草稿写入时间戳一并存储，**超过 7 天**的草稿读取时直接丢弃（避免过期数据干扰）
5. 学生 dashboard 待完成作业卡上加一个 chip `<StatusChip status="进行中" />`（已是 StatusChip 支持的状态），用于提示有未完成草稿

#### 涉及文件
- `src/app/s/homework/[id]/page.tsx`（主修改，新增草稿读写逻辑）
- `src/app/s/dashboard/page.tsx`（加"进行中"chip 提示）
- 可选：`src/lib/draft.ts`（抽个小工具封装 read/write/clear，方便未来复用到 submit 页）

#### 数据库变更
**无**。纯前端 localStorage 即可。

#### 边界与不做
- 不做云端同步、不做跨设备
- 不做"自动提交"（避免误提交）
- 草稿只在同一浏览器同一学生姓名下生效

---

### ② AI 错题分析多轮答疑（P1）

#### 用户痛点
当前 `/api/student/wrong-analysis` 是**一次性调用**：学生看完 AI 给的"考点 / 错因 / 学习建议"，如果还没懂，只能点"重新生成"——得到大概率相似的内容。无法对话式地追问"为什么这里要通分？给我个例子"。

#### 用户故事
- 作为学生，我希望在错题 AI 分析下面有一个"继续问"输入框
- 我希望追问后 AI 能基于这道题的上下文（题目 / 我的答案 / 正确答案 / 之前的分析）回答，而不是凭空回答
- 我希望最近 5-10 轮对话在我下次进这道题时还在
- 我希望追问历史可以折叠/展开，不挤占主分析区

#### 功能需求
1. 新建表 `wrong_question_chat`：
   ```
   id INTEGER PRIMARY KEY
   answer_id INTEGER NOT NULL  -- FK to objective_answers
   role TEXT NOT NULL          -- 'user' | 'assistant'
   content TEXT NOT NULL
   created_at TEXT NOT NULL
   ```
2. 新建 API：
   - `GET /api/student/wrong-analysis/chat?answer_id=X` — 拉历史
   - `POST /api/student/wrong-analysis/chat` body `{ answer_id, question }` — 发新问题，服务端拼上下文（题目/答案/原分析/历史对话）调 AI，落库返回 assistant 消息
3. 在 `/s/homework/[id]` 和 `/s/wrongbook` 两处"AI 分析" AIBlock 下面，加可折叠的"继续问 AI"区块：
   - 历史消息列表（user 右对齐学生蓝 / assistant 左对齐紫色 AI 风格）
   - 底部一个 textarea + "提问"按钮
   - loading 状态用 `<Loader2 className="animate-spin"/>`
4. 上下文窗口截断：只发最近 10 轮（5 user + 5 assistant），避免 token 爆
5. Prompt 模板放 `src/lib/prompts.ts`，函数名 `buildWrongAnalysisChatPrompt(context)`

#### 涉及文件
- `src/lib/db.ts` — 新增 `wrong_question_chat` 表 migration
- `src/lib/prompts.ts` — 新增 chat prompt
- `src/lib/ai.ts` — 已有 AI 调用封装，复用即可
- `src/app/api/student/wrong-analysis/chat/route.ts` — 新建 GET + POST
- `src/app/s/homework/[id]/page.tsx`、`src/app/s/wrongbook/page.tsx` — 加 UI

#### 数据库变更
新增表 `wrong_question_chat`（见上）。

#### 边界与不做
- 不做语音输入、不做图片附件、不做 markdown 渲染（纯文本即可，必要时再加）
- 每个错题最多 20 轮（再多前端折叠隐藏，超过 50 条服务端拒绝写入）
- 不做"分享对话给同学"等社交功能

---

### ③ 家长端反馈通道（P1）

#### 用户痛点
家长在 `/p/report/[token]` 看完周报后，**没有任何回应入口**。教师不知道家长有没有看、有没有疑问，沟通是单向广播。

#### 用户故事
- 作为家长，看完报告我希望能一键标记"我看到了"，让老师知道
- 作为家长，如果对报告有疑问/想跟老师沟通，希望能留个言（一两句话即可）
- 作为老师，希望在 `/parent-reports/[id]` 编辑页或 workbench 上看到哪些报告"已查看"、哪些有留言
- 作为老师，希望能简单回复一句（不需要完整聊天，类似邮件 reply）

#### 功能需求
1. 扩展现有 `parent_reports` 表：
   ```
   ALTER TABLE parent_reports ADD COLUMN parent_viewed_at TEXT;
   ALTER TABLE parent_reports ADD COLUMN parent_feedback TEXT;
   ALTER TABLE parent_reports ADD COLUMN parent_feedback_at TEXT;
   ALTER TABLE parent_reports ADD COLUMN teacher_reply TEXT;
   ALTER TABLE parent_reports ADD COLUMN teacher_reply_at TEXT;
   ```
2. `GET /api/parent-reports/by-token/[token]` 在返回时顺便 `UPDATE ... SET parent_viewed_at = now WHERE parent_viewed_at IS NULL`（幂等首次记录）
3. `/p/report/[token]` 页面底部加两个 CTA：
   - **"已收到 👍"** 按钮（点击后写入一个 `acknowledged` 标记，UI 变成 disabled+"已确认"）
   - **"想跟老师说几句"** 展开 textarea，提交时写入 `parent_feedback`
4. 新增 API：`POST /api/parent-reports/by-token/[token]/feedback` body `{ feedback }` — 写入家长反馈
5. 新增 API：`POST /api/parent-reports/[id]/reply` body `{ reply }` — 教师回复
6. 教师端 `/parent-reports`（列表）和 `/parent-reports/[id]`（详情）补充展示：
   - 列表加"家长已看 / 有留言"chip
   - 详情页加"家长留言"卡 + "回复"输入框
   - 工作台 `/teacher/workbench` 在"家长报告草稿"区块加一个"未回复留言 X 条"小提示

#### 涉及文件
- `src/lib/db.ts` — `parent_reports` 表加 5 列
- `src/app/api/parent-reports/by-token/[token]/route.ts` — 首次 view 时打时间戳
- `src/app/api/parent-reports/by-token/[token]/feedback/route.ts` — 新建
- `src/app/api/parent-reports/[id]/reply/route.ts` — 新建
- `src/app/p/report/[token]/page.tsx` — 加 CTA 和 feedback UI
- `src/app/(teacher)/parent-reports/page.tsx` — 列表加 chip
- `src/app/(teacher)/parent-reports/[id]/page.tsx` — 详情加家长留言卡 + 回复
- `src/app/(teacher)/teacher/workbench/page.tsx` — 加"未回复留言"提示
- `src/app/api/teacher/workbench/route.ts` — 聚合返回未回复数

#### 数据库变更
`parent_reports` 表加 5 列（见上）。注意 migration 写法要 idempotent（参考 `db.ts` 现有迁移模式）。

#### 边界与不做
- 留言一来一回各 1 次即可，不做完整聊天线程
- 不做留言通知给老师（这归到 ④ 通知系统）
- 不做家长间留言、家长不能看到其他家长的留言

---

### ④ 报告送达通知系统（P2）

#### 用户痛点
现状：教师审完家长周报 → 点击"复制链接" → 通过自己的微信/短信发给家长。**整个流水线最关键的"送达"环节是人工的**，老师可能漏发、忘记发、发错家长。

#### 用户故事
- 作为老师，审完报告点"标记已发送"时，系统自动通过某种渠道把报告链接推给家长
- 作为家长，无需登录系统也能收到报告通知（站内消息看不到）
- 作为老师，能看到"已送达 / 未送达"的状态

#### 功能需求
本需求最大的不确定性在**渠道选择**，列出几个方案让你选：

| 方案 | 实现成本 | 家长体验 | 部署难度 |
|---|---|---|---|
| **A. 邮件**（Resend / SendGrid 免费档） | 低 | 一般，家长不一定常看邮件 | 简单（API key 即可） |
| **B. 微信公众号模板消息** | 高 | 最好（家长几乎都用微信） | 需公众号资质 + 用户关注公众号 + 拿到 openid |
| **C. 短信**（阿里云 / 腾讯云） | 中 | 好但有骚扰感 | 需要实名审核 + 模板审批 + 计费 |
| **D. 第三方推送服务**（如 Bark、Server 酱、企业微信群机器人推老师转发） | 低 | 中等 | 简单但绕了一圈 |
| **E. 站内消息 + 二维码扫描登录提醒** | 低 | 差，家长还是要主动来 | 简单 |

**推荐先做 A（邮件）打通流程**，后续再叠加 B/C。本需求按 A 方案落地：

1. `students` 表加 `parent_email TEXT`（在 `/students` 编辑学生时录入）
2. 集成 Resend SDK（或 SMTP），环境变量 `RESEND_API_KEY` / `MAIL_FROM`
3. 新建 `src/lib/mail.ts` 封装 `sendReportEmail({ to, studentName, period, reportLink })`
4. `parent_reports` 表加 `delivery_method`（'email'|'manual'）、`delivery_attempted_at`、`delivery_success`、`delivery_error`
5. 在 `/parent-reports/[id]` 当报告状态从 draft → sent 时（现在已有这个操作）触发邮件发送
6. 教师端能看到"已通过邮件送达 ✓"或"邮件失败：xxx"状态
7. 邮件模板用纯 HTML，包含学生名 / 周期 / "查看完整报告"按钮（指向 `/p/report/[token]`） / 老师署名

#### 涉及文件
- `src/lib/db.ts` — students 加 `parent_email`，parent_reports 加 4 列
- `src/lib/mail.ts` — 新建邮件发送封装
- `src/app/api/parent-reports/[id]/route.ts` PUT — 状态变更时触发发送
- `src/app/(teacher)/students/page.tsx` — 学生编辑表单加邮箱字段
- `src/app/(teacher)/parent-reports/[id]/page.tsx` — 显示送达状态
- `.env.local.example` — 加 RESEND_API_KEY 注释
- `package.json` — 加 `resend` 依赖

#### 数据库变更
- `students` 加 `parent_email`
- `parent_reports` 加 `delivery_method` `delivery_attempted_at` `delivery_success` `delivery_error`

#### 边界与不做
- 不做退订管理（教培内部使用，不发营销邮件）
- 不做邮件打开追踪（隐私 + 复杂度）
- 不做模板自定义编辑（先用一个固定模板，未来需要时再做）
- 失败重试：第一版只发一次，失败让教师手动重发；不做后台 cron 自动重试

---

## 四、工作规则（沿用 CLAUDE.md）

- 每完成一个需求（不是一个文件），跑 `npx tsc --noEmit` + 重启 dev server
- 每次完成后回头检查需求里的每条"功能需求"是否都覆盖到
- 不删除现有 API / 数据库字段
- 数据库 migration 必须 idempotent（用 `CREATE TABLE IF NOT EXISTS` 和 `ALTER TABLE ... ADD COLUMN` 配 try-catch）
- 新建 API 路由要符合现有命名风格（kebab-case，复数名词）
- UI 改动用现有共享组件（StatCard / AIBlock / StatusChip / Letter / ...），不要重新造轮子

## 五、出错处理与回滚

- 所有 AI 调用 + 邮件发送要有 try-catch + 友好错误提示
- DB migration 失败应该让 dev server 不能启动而不是带 bug 继续跑
- 用户操作（提交答案 / 发送邮件 / 写留言）失败时，UI 必须明确告诉用户失败原因，不能静默

## 六、推进顺序建议

1. **先做 ① 草稿保存** —— 一晚上完事，前端纯活，不动后端不动 DB，最快见效
2. **再做 ③ 家长反馈** —— 加 5 列 + 2 个 API + 几处 UI，结构清晰
3. **再做 ② AI 多轮答疑** —— 新表 + 新 API + chat UI，是最有产品差异化价值的一项
4. **最后做 ④ 通知（邮件版）** —— 需要选邮件服务、申请 API key、调通 SMTP，外部依赖最多

每完成一项后跟我确认效果再开下一项。

---

> 文档版本：v1 · 2026-05-16
