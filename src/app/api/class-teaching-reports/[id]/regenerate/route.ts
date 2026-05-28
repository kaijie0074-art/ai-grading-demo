import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { logger } from '@/lib/logger'

// POST: 重新生成教学报告的 AI 内容
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const reportId = Number(params.id)
    const existing = db.prepare('SELECT * FROM class_teaching_reports WHERE id = ?').get(reportId) as Record<string, unknown> | undefined
    if (!existing || !isOwnedBy(existing as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '未找到该报告' }, { status: 404 })
    }

    // Reuse the generate logic
    const sourceDataJson = existing.source_data_json as string
    if (!sourceDataJson) {
      return NextResponse.json({ error: '报告缺少源数据，无法重新生成' }, { status: 400 })
    }

    const sourceData = JSON.parse(sourceDataJson)

    // Call AI with same prompt
    const prompt = buildPrompt(sourceData, existing.start_date as string, existing.end_date as string)

    const aiResult = await callAIJson({
      prompt,
      system: '你是一位专业的教培机构教学顾问，擅长分析班级学习数据并给出教学建议。请严格按照要求的 JSON 格式输出，所有建议必须基于提供的真实数据。',
      maxTokens: 4000,
      temperature: 0.3,
    })

    const content = formatReport(aiResult, existing.class_name as string, existing.start_date as string, existing.end_date as string)

    db.prepare(`
      UPDATE class_teaching_reports SET
        ai_result_json = ?,
        content = ?,
        status = 'draft',
        reviewed_at = NULL,
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(JSON.stringify(aiResult), content, reportId)

    const updated = db.prepare('SELECT * FROM class_teaching_reports WHERE id = ?').get(reportId)
    return NextResponse.json(updated)
  } catch (error: unknown) {
    logger.error('重新生成教学报告失败:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}

function buildPrompt(sourceData: Record<string, unknown>, startDate: string, endDate: string): string {
  const classInfo = sourceData.classInfo as { name: string; subject: string; student_count: number }
  const hwStats = sourceData.homeworkStats as { published_count: number; submission_rate: number; avg_accuracy: number }
  const topWrongQuestions = sourceData.topWrongQuestions as { question_text: string; error_rate: number; knowledge_point: string; question_no: number }[]
  const weakKP = sourceData.weakKnowledgePoints as { knowledge_point: string; error_count: number; student_count: number }[]
  const errorReasons = sourceData.errorReasonDistribution as { error_reason: string; count: number }[]
  const students = sourceData.studentsNeedingAttention as { student_name: string; accuracy: number; reasons: string[] }[]
  const reviewStats = sourceData.reviewTaskStats as { total: number; completed: number }

  return `请根据以下班级学习数据，生成教学建议报告。所有建议必须基于真实数据，不要编造。

## 班级信息
- 班级名称: ${classInfo.name}
- 学科: ${classInfo.subject || '未设置'}
- 学生人数: ${classInfo.student_count}
- 分析时间段: ${startDate} 至 ${endDate}

## 作业统计
- 已发布作业数: ${hwStats.published_count}
- 提交率: ${hwStats.submission_rate}%
- 平均正确率: ${hwStats.avg_accuracy}%

## 错误率最高的题目 (Top 5)
${topWrongQuestions.map((q, i) => `${i + 1}. [${q.knowledge_point || '未标注'}] ${q.question_text.slice(0, 100)}... 错误率: ${q.error_rate}%`).join('\n')}

## 薄弱知识点 (Top 5)
${weakKP.map((wp, i) => `${i + 1}. ${wp.knowledge_point}: 错误${wp.error_count}次, 涉及${wp.student_count}名学生`).join('\n')}

## 错因分布
${errorReasons.map(er => `- ${er.error_reason}: ${er.count}次`).join('\n')}

## 需要关注的学生
${students.map(s => `- ${s.student_name}: 正确率${s.accuracy}%, 原因: ${s.reasons.join(', ')}`).join('\n')}

## 复习任务完成情况
- 总复习任务: ${reviewStats.total}
- 已完成: ${reviewStats.completed}

请输出以下 JSON 格式:
{
  "overallSummary": "整体教学情况总结（2-3句话）",
  "keyWeakPoints": [{"knowledgePoint": "知识点", "reason": "薄弱原因分析", "teachingSuggestion": "具体教学建议"}],
  "recommendedQuestionsToReview": [{"questionNo": "题号或描述", "reason": "需要复习的原因", "teachingApproach": "推荐的教学方法"}],
  "commonErrorReasons": [{"errorReason": "错因", "explanation": "该错因的具体表现", "intervention": "干预措施"}],
  "studentsToFollowUp": [{"studentName": "学生姓名", "reason": "需要关注的原因", "suggestedAction": "建议的行动"}],
  "nextClassPlan": "下一节课的教学计划建议",
  "homeworkSuggestion": "作业布置建议",
  "teacherActionList": ["行动项1", "行动项2", "行动项3"]
}`
}

function formatReport(aiResult: Record<string, unknown>, className: string, startDate: string, endDate: string): string {
  const lines: string[] = []
  lines.push(`# ${className} 教学建议报告`)
  lines.push(`分析周期: ${startDate} 至 ${endDate}\n`)

  if (aiResult.overallSummary) {
    lines.push(`## 整体总结\n${aiResult.overallSummary}\n`)
  }

  const weakPoints = aiResult.keyWeakPoints as { knowledgePoint: string; reason: string; teachingSuggestion: string }[] | undefined
  if (weakPoints && weakPoints.length > 0) {
    lines.push('## 薄弱知识点分析')
    weakPoints.forEach((wp, i) => {
      lines.push(`${i + 1}. **${wp.knowledgePoint}**`)
      lines.push(`   - 原因: ${wp.reason}`)
      lines.push(`   - 建议: ${wp.teachingSuggestion}`)
    })
    lines.push('')
  }

  const questions = aiResult.recommendedQuestionsToReview as { questionNo: string; reason: string; teachingApproach: string }[] | undefined
  if (questions && questions.length > 0) {
    lines.push('## 推荐复习题目')
    questions.forEach((q, i) => {
      lines.push(`${i + 1}. ${q.questionNo}: ${q.reason}`)
      lines.push(`   教学方法: ${q.teachingApproach}`)
    })
    lines.push('')
  }

  const errorReasons = aiResult.commonErrorReasons as { errorReason: string; explanation: string; intervention: string }[] | undefined
  if (errorReasons && errorReasons.length > 0) {
    lines.push('## 常见错因及干预')
    errorReasons.forEach((er, i) => {
      lines.push(`${i + 1}. **${er.errorReason}**: ${er.explanation}`)
      lines.push(`   干预措施: ${er.intervention}`)
    })
    lines.push('')
  }

  const students = aiResult.studentsToFollowUp as { studentName: string; reason: string; suggestedAction: string }[] | undefined
  if (students && students.length > 0) {
    lines.push('## 需要关注的学生')
    students.forEach((s, i) => {
      lines.push(`${i + 1}. **${s.studentName}**: ${s.reason}`)
      lines.push(`   建议: ${s.suggestedAction}`)
    })
    lines.push('')
  }

  if (aiResult.nextClassPlan) {
    lines.push(`## 下一节课计划\n${aiResult.nextClassPlan}\n`)
  }

  if (aiResult.homeworkSuggestion) {
    lines.push(`## 作业建议\n${aiResult.homeworkSuggestion}\n`)
  }

  const actions = aiResult.teacherActionList as string[] | undefined
  if (actions && actions.length > 0) {
    lines.push('## 教师行动清单')
    actions.forEach((a, i) => {
      lines.push(`- [ ] ${a}`)
    })
  }

  return lines.join('\n')
}
