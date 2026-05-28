# 产品体验整改记录 — 教师 / 家长 / 学生三视角

> 来源：2026-05-22 三视角产品 review。本文件实时记录每项的改动过程、文件、决策、验证。
> 整改前快照：`../ux-improvements-src-backup-20260522-014447.tar.gz`

## 进度总览

| # | 项目 | 视角 | 状态 |
|---|------|------|------|
| 1 | 数据库 schema 前置 + 共享库 | 基建 | ✅ |
| 2 | 教师端通知系统（铃铛落地） | 教师 | ✅ |
| 3 | 新教师上手引导 / 空状态 | 教师 | ✅ |
| 4 | 学生批量导入 | 教师 | ✅ |
| 5 | 工作台 → 可操作的"今日"任务中心 | 教师 | ✅ |
| 6 | 答题卡扫描：低置信度人工订正 | 教师 | ✅ |
| 7 | 答题卡扫描：移动端调摄像头拍照 | 教师 | ✅ |
| 8 | 家长报告批量审核提效 | 教师 | ✅ |
| 9 | 学生 PIN 登录 + 去掉重复输姓名 | 学生 | ✅ |
| 10 | 作业逐题断点保存 / 恢复 | 学生 | ✅ |
| 11 | 练习闭环修复（可达 + 顺畅） | 学生 | ✅ |
| 12 | 交卷后即时呈现"为什么错" | 学生 | ✅ |
| 13 | 学生成长曲线 / "我的进步" | 学生 | ✅ |
| 14 | 学生游戏化（连击 / 徽章 / 知识点地图） | 学生 | ✅ |
| 15 | 家长多孩子 + 家长会话（免重复输码） | 家长 | ✅ |
| 16 | 家长看板换成家长听得懂的话 | 家长 | ✅ |
| 17 | 家长可操作钩子（在家怎么帮 + 陪练回执） | 家长 | ✅ |
| 18 | 家长主动正向时刻推送 | 家长 | ✅ |
| 19 | 通知渠道抽象层（邮件 + 微信/短信接入点） | 家长 | ✅ |
| 20 | 更完整的家校留言会话 | 家长 | ✅ |
| 21 | 最终验证 tsc + build | — | ✅ |

图例：⬜ 待办 / 🔧 进行中 / ✅ 完成 / ⚠️ 部分完成（见说明）

---

## 改动日志

### 准备 — 2026-05-22
- src + package.json 快照：`ux-improvements-src-backup-20260522-014447.tar.gz`
- 创建本记录文件。

### ✅ #1 数据库 schema 前置 + 共享库
**改动文件：** `src/lib/db.ts`、`src/lib/mail.ts`
**新增表（db.ts，全部 idempotent）：**
- `notifications` — 教师端站内通知（铃铛）。teacher_id 归属，read_at 空=未读，带 type/link/related。
- `family_messages` — 家校留言会话（多轮）。一个学生一条会话线，sender_role=teacher/parent，kind 区分普通留言/陪练回执/正向时刻。
- `parent_sessions` — 家长会话 token（验证一次后 30 天免重复输码）。
- `student_gamification` — 连击天数 / 累计正确 / 徽章 JSON。
- `notification_deliveries` — 通知渠道发送日志（email/wechat/sms）。
**新增列：** `students.login_pin`（PIN 登录）、`answer_sheet_scans.corrected_at`（人工订正时间戳）。
**新增共享库：**
- `src/lib/notify.ts` — 渠道抽象层 `sendViaChannel()`：email 走 Resend，wechat/sms 留接入点（记 skipped）；`channelAvailable()` 供 UI 判断。
- `src/lib/notifications.ts` — 教师站内通知 helper：`createNotification` / `createNotificationOnce`（去重）/ `listNotifications` / `unreadCount` / `markRead` / `markAllRead`。
- `src/lib/mail.ts` 新增 `sendNotificationEmail()` — 通用通知邮件（可选 CTA 按钮），供正向时刻推送等复用。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #2 教师端通知系统（铃铛落地）
**新增文件：**
- `src/app/api/notifications/route.ts` — GET 返回当前教师最近 30 条通知 + 未读数；POST `{action:'read',id}` / `{action:'read-all'}` 标记已读。均走 `requireTeacher` 鉴权。
- `src/components/teacher/NotificationBell.tsx` — 顶栏铃铛：45s 轮询未读数、未读红点角标、下拉面板展示通知列表、点条目跳转 `link` 并标记已读、"全部已读"、点外部关闭。拉取失败静默（旁路功能）。
**改动文件：**
- `src/components/teacher/TeacherShell.tsx` — 顶栏挂载 `<NotificationBell />`。
- `src/app/api/parent-reports/by-token/[token]/feedback/route.ts` — 家长提交报告反馈时 `createNotification` 触发教师站内通知。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #3 新教师上手引导 / 空状态
**新增文件：**
- `src/components/ui/EmptyState.tsx` — 通用空状态组件：图标 + 标题 + 说明 + 可选 CTA（href 或 onClick）。导出到 `ui/index.ts`。
- `src/app/api/teacher/onboarding/route.ts` — GET 返回当前教师 classes/students/questions/homeworks/reports 的计数（带 owner 过滤），供引导清单判断步骤完成情况。
- `src/components/teacher/TeacherOnboarding.tsx` — 工作台顶部引导清单：4 步「创建班级 → 添加学生 → 导入题目 → 布置作业」，已完成打勾、下一步高亮 CTA、进度计数。4 步全部完成自动隐藏；可手动收起（localStorage 记忆，不再打扰）。
**改动文件：**
- `src/app/(teacher)/teacher/workbench/page.tsx` — 概览数据上方挂载 `<TeacherOnboarding />`。
- `src/app/(teacher)/classes/page.tsx`、`students/page.tsx`、`questions/page.tsx`、`objective-homeworks/_components/HomeworkList.tsx` — 列表页空状态从一行灰字升级为 `EmptyState`（图标 + 说明 + 创建/导入 CTA）。HomeworkList 新增 `onCreate` prop 由 page.tsx 注入。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #4 学生批量导入
**新增文件：**
- `src/app/api/students/batch/route.ts` — POST `{ class_id?, students:[{name,parent_email?}] }`：归一化去空名 + 单次去重 + 上限 200；同名学生（同班级 + 同 owner，未归档）自动跳过；事务批量 INSERT，每人生成家长查看码。返回 created/skipped/skippedNames。
- `src/app/(teacher)/students/_components/BatchImportModal.tsx` — 批量导入弹窗：粘贴名单（每行一个学生，支持「姓名」或「姓名,家长邮箱」，逗号/中文逗号/顿号/Tab 分隔，可从 Excel 整列粘贴），实时解析预览（识别人数 + 含邮箱数 + 姓名 chip），选择导入班级，一次提交。
**改动文件：**
- `src/app/(teacher)/students/page.tsx` — 列表头新增「批量导入」按钮；接入 `useToast` 反馈导入结果并 refetch。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #5 工作台 → 今日任务中心
**新增文件：**
- `src/components/teacher/TodayTasks.tsx` — 工作台「今日待办」卡片：把原来 4 张被动数字卡片换成可一键直达处理的待办列表。聚合 待批改作业 / 未回复家长留言 / 待审核周报 / 高优课后跟进 / 需关注学生 五类，仅显示 count>0 的，按优先级（红=high/黄=medium）排序，每条带「去批改/去回复/…」直达 CTA。全部清零时给正反馈（"今天没有待办，做做规划吧"）。底部展示近 7 日提交率作为度量。
**改动文件：**
- `src/app/(teacher)/teacher/workbench/page.tsx` — 用 `<TodayTasks>` 替换原 4 张 StatCard 概览网格；清理不再使用的 `StatCard`/`Inbox`/`Target` 导入。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #6 答题卡扫描：低置信度人工订正
**新增文件：**
- `src/app/api/answer-sheets/[id]/scan/[scanId]/route.ts` — PATCH `{ answers }`：教师订正后按标准答案重新判分，更新 `recognized_answers`/`per_question_json`/`score`/`total` 并写 `corrected_at`。带答题卡 + 扫描记录双重 owner 校验。
**改动文件：**
- `src/lib/db.ts` — `answer_sheet_scans` 新增 `low_confidence_json` 列（持久化 AI 标记的低置信度题号）。
- `src/app/api/answer-sheets/[id]/scan/route.ts` — 扫描时持久化 `low_confidence_json`。
- `src/app/(teacher)/answer-sheets/[id]/scan/page.tsx` — `ResultTable` 升级为可订正：低置信度题号黄色高亮 + 顶部提示条；「订正答案」进入编辑态后逐题学生答案变输入框，统计改动数，「保存订正」调 PATCH 重新判分并就地刷新得分；标题显示「已人工订正」标记。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #7 答题卡扫描：移动端调摄像头拍照
**改动文件：**
- `src/app/(teacher)/answer-sheets/[id]/scan/page.tsx` — 新增隐藏的 `<input type="file" accept="image/*" capture="environment">`（直接打开后置摄像头）；空状态与工具栏各加「拍照」按钮（`sm:hidden`，仅移动端显示），拍完即入扫描队列。桌面端维持「选择文件」为主操作。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #8 家长报告批量审核提效
**新增文件：**
- `src/lib/parent-report-delivery.ts` — 抽出 `triggerDelivery(reportId)`（周报转 sent 时发家长邮件、记录 delivery_* 结果），供单份 PUT 与批量发送复用。
- `src/app/api/parent-reports/batch/route.ts` — POST `{ action:'finalize'|'send', ids }`：finalize 把待审核（draft）批量转「已审核」；send 把未发送的批量转 sent 并 `mapLimit(...,3,...)` 并发发邮件。逐份 owner 校验、非目标状态自动跳过，返回 processed/skipped。`maxDuration=300`。
**改动文件：**
- `src/app/api/parent-reports/[id]/route.ts` — 改为从 `parent-report-delivery` 导入 `triggerDelivery`（移除本地副本）。
- `src/app/(teacher)/parent-reports/page.tsx` — 新增状态筛选下拉（待审核/已审核/已发送，待审核带计数）；批量操作区加「批量审核通过」「批量发送」按钮，按选中报告的状态动态算可处理数并禁用/计数；批量发送前 `confirm` 二次确认（对外发邮件）；结果走 toast。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #9 学生 PIN 登录 + 去掉重复输姓名
**新增文件：**
- `src/app/api/student/roster/route.ts` — GET `?classId=` 返回班级未归档学生的 id+name（公开），供登录页「选名字」。
- `src/app/api/student/verify/route.ts` — POST `{classId,studentId,pin}` 校验 4 位登录 PIN；按学生限流（1 小时 10 次，成功清零等效只计失败），防 PIN 枚举。
**改动文件：**
- `src/lib/db.ts` — 新增一次性迁移 `002_backfill_student_login_pin`：存量学生 `login_pin` 为空的回填 4 位随机 PIN。
- `src/app/api/students/route.ts`、`students/batch/route.ts` — 新建学生（单个 / 批量）时生成 `login_pin`。
- `src/app/s/page.tsx` — 登录流程重做：① 选班级 → ② 从名单点选姓名（不再手输，杜绝错别字）→ ③ 输 PIN 校验。已登录过的学生进页面直接「一键继续以 XXX 学习」（localStorage 记忆），可「切换其他同学」。
- `src/app/(teacher)/students/page.tsx` — 学生列表新增「登录 PIN」列，方便老师告知学生。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #10 作业逐题断点保存 / 恢复
> 现状：已有 `lib/draft.ts` 的 localStorage 草稿（同设备断点）。本项补上服务端草稿——换设备 / 清缓存也能恢复。
**新增文件：**
- `src/app/api/objective-homeworks/[id]/draft/route.ts` — GET `?student=` 取草稿；PUT upsert 草稿（`ON CONFLICT` 按 homework_id+student_name 唯一）。公开访问，与 submit 路由一致。
**改动文件：**
- `src/lib/db.ts` — 新增 `homework_drafts` 表（homework_id+student_name 唯一，存 answers_json/current_index，FK 级联）。
- `src/app/api/objective-homeworks/[id]/submit/route.ts` — 提交成功后删除该作业的服务端草稿（authoritative 清理）。
- `src/app/s/homework/[id]/page.tsx` — 恢复逻辑改为「本地优先、服务端兜底」：localStorage 无草稿时拉服务端草稿；答题中除 500ms 写 localStorage 外，再 debounce 3s 同步到服务端；「重新开始」同时清服务端草稿。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #11 练习闭环修复（可达 + 顺畅）
**顺畅——消灭静默失败：** 生成 / 提交「同类练习」、加载错题 AI 解析原来 `catch {}` 静默吞错，AI 超时/限流时学生点了没反应、不知能重试。
**改动文件：**
- `src/app/s/wrongbook/page.tsx` — `generatePractice`/`submitPractice` 失败改 `useToast` 报错可重试；生成结果为空也明确提示。
- `src/app/s/homework/[id]/page.tsx` — `handleLoadAnalysis`/`handleGeneratePractice`/`handleSubmitPractice` 同样处理 `!res.ok` 与异常，toast 报错；空练习题也提示。
**可达——深链定位：**
- `src/app/s/wrongbook/page.tsx` — `filterMastery` 支持从 `?mastery=` 初始化。
- `src/app/s/dashboard/page.tsx` — 「继续错题练习」「同类练习」CTA 带 `mastery=练习中`，点进去直接筛到要练的题，不用自己翻。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #12 交卷后即时呈现"为什么错"
> 原来错题卡只把老师解析折叠在「展开教师解析」里，"为什么错"要么藏着、要么干等 AI。
**改动文件：**
- `src/app/s/homework/[id]/_components/WrongQuestionCard.tsx` — 错题卡在「你的答案 / 正确答案」下方新增常驻「为什么错」黄框：有老师解析就直接展开（零等待），没有则提示对照答案自查 + AI 分析在路上；AI 详细分析加载中显示「AI 正在分析这道题为什么错…」让学生知道更深入的分析正在生成（result phase 仍自动触发 AI 分析）。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #13 学生成长曲线 / "我的进步"
**新增文件：**
- `src/app/api/student/progress/route.ts` — GET `?class_id=&student_name=` 返回该生在本班所有客观题作业的正确率时间序列 + 汇总（完成份数 / 平均正确率 / 最高 / 趋势=后半段均值−前半段均值）。
- `src/app/s/progress/page.tsx` — 「我的进步」页：汇总卡 + 进步趋势提示（上升/下滑/平稳，配鼓励文案）+ 手绘 SVG 正确率成长曲线（含 60% 参考线）+ 逐次作业记录条。空状态引导去做作业。
**改动文件：**
- `src/app/s/dashboard/page.tsx` — 新增「我的进步」入口卡，跳转 `/s/progress`。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #14 学生游戏化（连击 / 徽章 / 知识点地图）
> 设计：游戏化数据全部由 `objective_submissions`/`objective_answers` 实时计算，不在提交路由埋点，结果始终与真实数据一致、无刷分风险（`student_gamification` 表暂留作未来缓存用）。
**新增文件：**
- `src/app/api/student/gamification/route.ts` — GET 计算连击（当前/最长，按有提交的日期连续段）、累计答对/正确率、7 枚徽章目录（起步/三日坚持/一周不断/小试牛刀/百题斩/满分时刻/火眼金睛，earned 由真实数据判定）、知识点地图（按 `knowledge_point` 聚合正确率，分 mastered/learning/weak 三档）。
**改动文件：**
- `src/app/s/dashboard/page.tsx` — 原「今日学习节奏」卡改为真实「连续学习 N 天 + 已点亮 M 枚徽章」连击卡，点击进入 `/s/progress`（合并了 #13 的进步入口）。
- `src/app/s/progress/page.tsx` — 「我的进步」页新增「我的徽章」九宫格（点亮/未点亮 lucide 图标）与「知识点地图」（按掌握度三色 chip）。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #15 家长多孩子 + 家长会话（免重复输码）
**新增文件：**
- `src/lib/parent-session.ts` — `createParentSession`（验证成功签发 30 天 token，写 `parent_sessions`，顺手清过期）/`getParentSession`（校验 token）。
- `src/app/api/parent/session/route.ts` — GET `?token=` 校验家长会话是否有效。
**改动文件：**
- `src/app/api/parent/verify/route.ts` — 验证成功后 `createParentSession`，响应带 `session_token`。
- `src/app/p/page.tsx` — 重做家长入口：localStorage `parent_children` 存多个孩子（token + 班级 + 姓名 + 查看码）；进页面逐个校验会话有效性，有效则进「我的孩子」列表，点孩子一键进档案、不再输码；「添加孩子」走原查看码验证流程；30 天后会话过期自动回到验证。仪表盘「切换」按钮天然回到孩子列表。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #16 家长看板换成家长听得懂的话
**改动文件：**
- `src/app/p/dashboard/page.tsx` — 家长仪表盘去术语、说人话：① 顶部新增「一句话了解孩子近况」总结卡，把作业数 / 正确率 / 待订正错题翻译成一句白话；② 学习状态文案改暖（学得扎实 / 稳步学习中 / 需要多陪一陪 / 刚开始数据还少）；③ 去掉装饰性英文标签（RECENT 30 DAYS / WEEKLY REPORTS）；④ 标题与指标改口语——「错题补救进度→错题订正进度」「薄弱知识点→孩子学得吃力的地方」「学习画像→孩子的完整学习情况」，Mini 指标「错题数→做错的题」「已看解析→看过讲解」「仍需巩固→还要再练」等。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #17 家长可操作钩子（在家怎么帮 + 陪练回执）
**新增文件：**
- `src/app/api/parent/practice-receipt/route.ts` — POST「陪练打卡」：`verifyParentAccess` 校验后写入 `family_messages`（kind=practice_receipt, sender_role=parent），并给作业归属老师 `createNotification` 站内通知。
**改动文件：**
- `src/app/p/dashboard/page.tsx` — 新增「在家可以这样帮」区：根据待订正错题数 / 薄弱知识点 / 正确率，动态给出 1~3 条具体可落地的家长动作；下方「陪练打卡」可填一句话回执并一键提交给老师，提交后显示「今天已打卡」。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #18 家长主动正向时刻推送
**新增文件：**
- `src/app/api/teacher/positive-moment/route.ts` — POST `{ student_id, content }`：教师推送正向时刻，写 `family_messages`（kind=positive_moment, sender_role=teacher），并尽力 `sendNotificationEmail` 邮件通知家长（失败不阻塞）。
- `src/app/api/parent/positive-moments/route.ts` — GET：家长侧读取本孩子收到的正向时刻（`verifyParentAccess` 鉴权）。
- `src/app/(teacher)/students/[id]/_components/PositiveMomentCard.tsx` — 教师学生详情页「发送鼓励给家长」卡：4 条快捷模板 + 自由文本，一键发送。
**改动文件：**
- `src/app/(teacher)/students/[id]/page.tsx` — 学生详情页接入 `PositiveMomentCard`。
- `src/app/p/dashboard/page.tsx` — 新增「老师的鼓励」区，按时间倒序展示收到的正向时刻。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #19 通知渠道抽象层（邮件 + 微信/短信接入点）
> 抽象层本体（`src/lib/notify.ts` 的 `sendViaChannel`/`channelAvailable` + `notification_deliveries` 表）已在 #1 基建步建好。本项让它真正被使用、可观测。
**新增文件：**
- `src/app/api/admin/notification-deliveries/route.ts` — GET（管理员）返回最近 50 条发送记录 + 按状态聚合。
**改动文件：**
- `src/app/api/teacher/positive-moment/route.ts` — 正向时刻邮件改为走 `sendViaChannel({channel:'email',...})`，每次发送自动落 `notification_deliveries` 日志（成功/失败/跳过）。
- `src/app/(teacher)/settings/page.tsx` — 管理员设置页新增「⑤ 通知发送记录」：状态聚合 chip + 最近发送明细表，并说明微信/短信为接入点占位（记 skipped）。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #20 更完整的家校留言会话
**新增文件：**
- `src/app/api/parent/messages/route.ts` — 家长侧：GET 拉完整留言时间线（含陪练回执 / 正向时刻）并标老师消息已读；POST 发留言并通知老师。
- `src/app/api/teacher/family-messages/route.ts` — 教师侧：GET 拉时间线并标家长消息已读（带 owner 校验）；POST 发留言。
- `src/components/FamilyChat.tsx` — 教师 / 家长共用对话视图：气泡按 viewerRole 左右对齐，陪练打卡 / 鼓励等特殊 kind 带小标签，底部输入框，主题色 accent 可选。
- `src/app/(teacher)/students/[id]/_components/FamilyMessagesCard.tsx` — 教师学生详情页家校留言卡。
- `src/app/p/dashboard/_components/FamilyMessagesSection.tsx` — 家长仪表盘家校留言区。
**改动文件：**
- `src/app/(teacher)/students/[id]/page.tsx` — 接入 `FamilyMessagesCard`。
- `src/app/p/dashboard/page.tsx` — 接入 `FamilyMessagesSection`（多轮对话取代原来一报告一次性的 parent_feedback）。
**验证：** `npx tsc --noEmit` 通过。

### ✅ #21 最终验证 tsc + build
- `npx tsc --noEmit` —— ✅ 全项目 0 类型错误。
- `npm run build` —— ✅ 生产构建通过，全部路由编译成功。
  - 构建时发现并修复一处隐患：`addColumnIfMissing` 在 `next build` 多 worker 进程并发打开同一 `app.db` 时，可能两个进程都过了 PRAGMA 检查后各自 ALTER，后者报 `duplicate column name`。已在 `src/lib/db.ts` 给 ALTER 包 try/catch，忽略「列已存在」错误（满足幂等语义），其它错误照常抛出。本轮新增的 3 个列（`corrected_at`/`low_confidence_json`/`login_pin`）触发了这个潜在竞态。
  - 构建日志中的 `Dynamic server usage` 提示为 Next.js 正常行为——用 `cookies`/`searchParams` 的 API 路由被正确标记为 `ƒ (Dynamic)`，非构建失败。

---

## 总结（2026-05-22）

三视角产品 review 的 21 项整改全部完成，`tsc` + `build` 通过。

**新增数据库对象：** `homework_drafts` 表；列 `answer_sheet_scans.low_confidence_json`；迁移 `002_backfill_student_login_pin`。（`notifications`/`family_messages`/`parent_sessions`/`student_gamification`/`notification_deliveries` 表与 `students.login_pin`/`answer_sheet_scans.corrected_at` 列在 #1 基建步已建。）

**新增共享库：** `notify.ts`、`notifications.ts`（#1）、`parent-report-delivery.ts`、`parent-session.ts`。
**新增通用组件：** `ui/EmptyState`、`FamilyChat`、`teacher/{NotificationBell,TeacherOnboarding,TodayTasks}`。

**仍建议后续跟进：**
1. 微信 / 短信渠道：`notify.ts` 已留接入点，对接服务商 SDK 后 `channelAvailable` 即可放开。
2. `student_gamification` 表目前未用（游戏化改为实时计算，无刷分风险）；如后续要做排行榜等重查询场景可改为缓存层。
3. 学生 PIN / 家长会话均为轻量鉴权（教培场景够用）；如安全要求提高可升级为带签名的 token。

---

## 二期：学生端体验追加（2026-05-22）

> Playwright 实测后，针对学生端 UX 的 4 项追加优化。`tsc` + `build` 均通过。

### ✅ A. 作业页去掉重复输姓名
**问题**：#9 做了 PIN 登录，但学生进作业页仍被要求重新输一次姓名。
**改动文件：**
- `src/app/s/homework/[id]/page.tsx` — 进页面读 localStorage 登录态（`student_authed`+`student_name`），已登录则带入身份并 `nameLocked`。
- `src/app/s/homework/[id]/_components/StartPhase.tsx` — `nameLocked` 时显示「以本人身份作答 · XXX」+「不是我？」切换链接，不再出输入框；未登录才回退到输入框。

### ✅ B. 游戏化做成「可追逐的循环」
**问题**：连击/徽章/知识点地图只是只读展示，缺反馈循环。
**改动文件：**
- `src/app/api/student/gamification/route.ts` — 每枚徽章新增 `progress`/`target`。
- `src/app/s/progress/page.tsx` — 未解锁徽章显示进度条 +「X/Y 还差多少」；新解锁徽章与 localStorage `seen_badges` 比对，新增的弹「恭喜解锁新徽章」庆祝条。

### ✅ C. AI 等待体验
**问题**：交卷后 AI 批改约 10~30s，学生干瞪转圈按钮。
**改动文件：**
- `src/app/s/homework/[id]/_components/GradingPhase.tsx`（新增）— 整屏「AI 批改中」过场，5 步文案分步推进（收卷→逐题批改→对照算分→生成解析→马上好）。
- `src/app/s/homework/[id]/page.tsx`、`_components/shared.tsx` — `Phase` 加 `grading` 态；提交时进过场，成功转 result、失败回 confirm。

### ✅ D. 学生自主发起练习
**问题**：练习只能等老师派（专项练习）或针对已有错题，学生不能主动挑知识点练。
**新增文件：**
- `src/lib/prompts.ts` 的 `buildKpPracticePrompt` — 按知识点直接出 3 道客观题。
- `src/app/api/student/self-practice/route.ts` — POST `{knowledge_point}` 即时生成练习题（不落库，一次性）。
- `src/app/s/self-practice/page.tsx` — 自主练习页：选知识点 → AI 出题 → 作答 → 客观题本地判分 → 看解析 →「再练一组 / 换知识点」。
**改动文件：**
- `src/app/s/progress/page.tsx` — 知识点地图每个 chip 改为可点，直达对应知识点的自主练习。
- `src/app/s/dashboard/page.tsx` — 新增「自主练习」入口卡。

---

---

## 三期：备课图片解析——配图 + 公式可读化（2026-05-22）

> 反馈：上传图片解析备课时，① 含「如图」的题没有图；② 公式被转写成 `$\boldsymbol{\dfrac{1}{x}}$` 裸 LaTeX，看不懂。
> 追加反馈：尝试的「按坐标裁剪配图」裁错了位置（框到别的题）。

### ✅ 公式可读化
- `src/lib/vision.ts` — 图片转写提示词改为「公式用人类可读纯文本」（分数 a/b、上标 ²ⁿ、√ π × ÷ ≤ ≥ 等 Unicode），禁止 LaTeX。
- 新增 `latexToReadable()` 兜底，把残留 `\boldsymbol \dfrac \sqrt $` 等转成可读文本。

### ✅ 配图：附原卷整页（不裁剪）
- vision 模型给的 bounding box 坐标不可靠（实测会框到完全无关的另一道题），**放弃精确裁剪**。
- `transcribeImageWithFigures()` 改为：把上传的原卷整页存盘（`sharp` 转正 + 缩放），凡配了图的题，题干处内联这一整页原图——图一定是对的。
- `QuestionText` 的几何/配图 `<img>` 包一层 `<a target=_blank>`，点击看大图；备课页配图尺寸放大到 max-h 460px。
- `fixFigureMarkdown()` 后处理修复解析 AI 偶尔改坏的图片 markdown。

**验证（Playwright）**：自制 4 题试卷图（仅第 2 题有配图）→ 上传备课 → 配图只挂在第 2 题、且是完整正确的原卷页（点击可放大）；公式全为可读纯文本，无裸 LaTeX。`tsc` + `build` 通过。

---

## 四期：备课解析完自动保存（2026-05-22）

> 反馈：备课解析完，一刷新就丢了，没有记录。

原因：`/lesson-prep/new` 解析出的结果只存在前端内存，必须手动点「保存到备课记录」才入库——没点就刷新会丢。

修复（`src/app/(teacher)/lesson-prep/new/page.tsx`）：
- 解析完成后**自动保存**为备课记录（POST `/api/lesson-preps`），并跳转到 `/lesson-prep/[id]` 详情页——此后刷新不会丢、列表里也有记录。
- `[id]` 详情页带 `?created=1` 时弹一次「已自动保存」提示并清掉 query。
- 自动保存失败时不跳转，保留解析结果 + 原「保存到备课记录」按钮作为手动兜底。

**验证（Playwright）**：上传图片解析 → 自动建记录并跳到 `/lesson-prep/3` → 刷新仍在（18 条批注）→ 备课列表里可见。
