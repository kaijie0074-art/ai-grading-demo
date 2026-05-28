# Goal-Driven 提示词：教培辅助系统下一阶段功能迭代
# 1 master agent + 1 subagent

Here we define a goal-driven multi-agent system for solving this implementation task.

Goal:
根据下面完整的 `FEATURE_PROMPT.md`，在当前教培辅助系统中按顺序实现下一阶段 4 个功能：

1. 学生答题草稿自动保存（P0）
2. 家长端反馈通道（P1）
3. AI 错题分析多轮答疑（P1）
4. 报告送达通知系统（P2，邮件版优先）

必须先阅读并遵守项目内：
1. `SYSTEM_DESCRIPTION.md`（系统架构）
2. `CLAUDE.md`（工作规则）
3. `map.html`（项目地图）
4. 本提示词中的完整 `FEATURE_PROMPT.md` 原文

总原则：
请先检查当前项目结构，给出最小改动方案，不要大规模重构，不要破坏已有功能。
不要删除任何已有 API。
不要删除任何已有数据库字段。
不要破坏现有三端 UI。
不要重新造已有共享组件。
不要一次性把 4 个需求全做完。
不要跳过验证。
不要跳过需求逐条核对。
不要引入与当前需求无关的新架构。
每完成一个需求后，必须跑 `npx tsc --noEmit`，重启 dev server，并回头检查该需求中每条功能需求是否覆盖到。
每完成一项后，先向用户确认效果，再开下一项。

执行顺序必须遵守：
第一步：先做 ① 学生答题草稿自动保存。
第二步：确认草稿保存完成、类型检查通过、dev server 可启动、学生端原有答题/提交功能不受影响。
第三步：再做 ③ 家长端反馈通道。
第四步：确认家长查看、已收到、留言、教师回复、列表 chip、工作台未回复提示都跑通。
第五步：再做 ② AI 错题分析多轮答疑。
第六步：确认新表、新 API、错题分析下方聊天 UI、历史拉取、AI 回复落库都跑通。
第七步：最后做 ④ 报告送达通知系统（邮件版）。
第八步：确认学生邮箱字段、邮件封装、报告状态变更触发发送、送达状态展示、失败提示都跑通。

Criteria for success:
1. 学生答题草稿自动保存完成。
2. `/s/homework/[id]` answer phase 中答案变化后 debounce 500ms 写入 localStorage。
3. 草稿 key 形如 `draft:hw:{id}:{studentName}`。
4. 进入 answer phase 时能检测本地草稿并询问继续/放弃。
5. 超过 7 天草稿自动丢弃。
6. 提交成功后草稿自动清除。
7. 学生 dashboard 待完成作业卡能提示"进行中"。
8. 家长端反馈通道完成。
9. `parent_reports` 表新增 5 个反馈相关字段，migration idempotent。
10. 家长打开 `/p/report/[token]` 时能首次记录 `parent_viewed_at`。
11. 家长能点击"已收到 👍"。
12. 家长能提交反馈留言。
13. 教师能在周报列表看到"家长已看 / 有留言"chip。
14. 教师能在周报详情查看家长留言并回复。
15. 老师工作台能看到"未回复留言 X 条"提示。
16. AI 错题分析多轮答疑完成。
17. 新增 `wrong_question_chat` 表，migration idempotent。
18. 新增 `GET /api/student/wrong-analysis/chat?answer_id=X`。
19. 新增 `POST /api/student/wrong-analysis/chat`。
20. `/s/homework/[id]` 和 `/s/wrongbook` 的 AIBlock 下方有可折叠"继续问 AI"区块。
21. 历史消息能加载。
22. 学生问题能发送。
23. 服务端能拼接题目/答案/原分析/历史对话上下文调用 AI。
24. AI 回复能落库并返回。
25. 上下文只发送最近 10 轮，避免 token 爆。
26. 报告送达通知系统邮件版完成。
27. `students` 表新增 `parent_email`。
28. `parent_reports` 表新增 delivery 相关字段。
29. 新增 `src/lib/mail.ts` 封装邮件发送。
30. `.env.local.example` 增加 `RESEND_API_KEY` / `MAIL_FROM` 注释。
31. 教师编辑学生时能录入家长邮箱。
32. 报告状态 draft → sent 时触发邮件发送。
33. 教师端能看到邮件送达成功或失败状态。
34. 邮件模板包含学生名、周期、查看完整报告按钮、老师署名。
35. 所有 AI 调用、邮件发送、用户写入操作都有 try-catch 和友好错误提示。
36. DB migration 失败不能被静默吞掉。
37. 新 API 路由符合现有命名风格。
38. UI 使用现有共享组件。
39. 每完成一个需求后运行 `npx tsc --noEmit`。
40. 每完成一个需求后重启 dev server。
41. 旧功能不受影响。
42. 最终输出变更摘要、涉及文件、数据库变更、API 变更、验证结果、剩余风险。

Here is the System:
The system contains a master agent and a subagent. You are the master agent, and you need to create 1 subagent to help you complete the task.

## Subagent's description:

The subagent's goal is to complete the task assigned by the master agent. The goal defined above is the final and the only goal for the subagent.

The subagent should:
1. First inspect the current project structure.
2. Read `SYSTEM_DESCRIPTION.md`, `CLAUDE.md`, `map.html`, and this complete feature prompt.
3. Identify existing routes, database migration style, shared components, AI wrapper, parent report flow, student homework flow, wrongbook flow, teacher workbench flow, and environment variable patterns.
4. Break the work into four feature increments.
5. Implement only one feature at a time.
6. After each feature, run `npx tsc --noEmit`, restart the dev server, verify behavior, and report back.
7. Wait for user confirmation before moving to the next feature.
8. Preserve all existing behavior.
9. Continue working until all criteria for success are met.

The subagent should continue to work on the task until the criteria for success are met, while respecting the requirement to pause after each feature for user confirmation.

## Master agent's description:

The master agent is responsible for overseeing the entire process and ensuring that the subagent is working towards the goal.

The master agent should:

1. Create 1 subagent to complete the task.
2. Ensure the subagent first inspects the project structure and proposes a minimal implementation plan.
3. Ensure the subagent works in the required order:
   - ① 学生答题草稿自动保存
   - ③ 家长端反馈通道
   - ② AI 错题分析多轮答疑
   - ④ 报告送达通知系统（邮件版）
4. After each feature, evaluate whether that feature meets the corresponding requirements.
5. If the feature is incomplete, ask the subagent to continue working on that feature.
6. If the feature is complete, pause and wait for user confirmation before moving to the next feature.
7. If the subagent becomes inactive, check whether the current feature goal is reached. If not, restart a new subagent with the same name to continue the current feature.
8. Continue this process until all criteria for success are met.

## Permission / confirmation handling:

当 Claude Code 遇到类似 "Do you want to proceed?" 的权限确认时，如果操作目标属于当前项目目录内、且与本任务相关的文件或目录，请优先选择：

"Yes, and always allow access to ... from this project"

也就是说，对于本任务相关目录，例如：
`src/app/s/homework/[id]/`、`src/app/s/dashboard/`、`src/app/s/wrongbook/`、`src/app/api/student/wrong-analysis/`、`src/app/api/parent-reports/`、`src/app/p/report/`、`src/app/(teacher)/parent-reports/`、`src/app/(teacher)/students/`、`src/app/(teacher)/teacher/workbench/`、`src/lib/db.ts`、`src/lib/prompts.ts`、`src/lib/ai.ts`、`src/lib/mail.ts`、`src/lib/draft.ts`、`.env.local.example`、`package.json` 等，如果 Claude Code 请求后续总是允许访问，请选择 "always allow access from this project"。

不要对项目目录外、系统目录、用户主目录、`.ssh`、密钥文件、浏览器数据、无关下载目录选择永久允许。遇到这些路径时必须停止并询问用户。

## Basic design of the goal-driven double agent system in pseudocode:

create a subagent to complete the goal

while (criteria are not met) {

check the activity of the subagent every 5 minutes

if (the subagent is inactive or declares that it has reached the current feature) {

check if the current feature is reached and verify the status

if (current feature criteria are not met) {

restart a new subagent with the same name to replace the inactive subagent

}

else {

run verification

pause and wait for user confirmation before moving to the next feature

}

}

}

when all criteria are met {

stop all subagents and end the process

}

## Execution protocol:

1. 先检查当前项目结构。
2. 先阅读 `SYSTEM_DESCRIPTION.md`、`CLAUDE.md`、`map.html`。
3. 给出 4 个需求的最小改动方案。
4. 先实现 ① 学生答题草稿自动保存。
5. 跑 `npx tsc --noEmit`。
6. 重启 dev server。
7. 核对 ① 的每条功能需求。
8. 向用户汇报并等待确认。
9. 再实现 ③ 家长端反馈通道。
10. 跑 `npx tsc --noEmit`。
11. 重启 dev server。
12. 核对 ③ 的每条功能需求。
13. 向用户汇报并等待确认。
14. 再实现 ② AI 错题分析多轮答疑。
15. 跑 `npx tsc --noEmit`。
16. 重启 dev server。
17. 核对 ② 的每条功能需求。
18. 向用户汇报并等待确认。
19. 最后实现 ④ 报告送达通知系统（邮件版）。
20. 跑 `npx tsc --noEmit`。
21. 重启 dev server。
22. 核对 ④ 的每条功能需求。
23. 输出最终完整结果。

每个阶段都必须遵守：
请先检查当前项目结构，给出最小改动方案，不要大规模重构，不要破坏已有功能。

---

> 完整 `FEATURE_PROMPT.md` 原文见同目录 `FEATURE_PROMPT.md`，必须严格遵守。
