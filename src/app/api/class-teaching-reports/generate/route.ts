import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { logger } from '@/lib/logger'

interface SourceData {
  classInfo: { name: string; subject: string; student_count: number }
  homeworkStats: { published_count: number; submission_rate: number; avg_accuracy: number }
  topWrongQuestions: { question_text: string; error_rate: number; knowledge_point: string; question_no: number }[]
  weakKnowledgePoints: { knowledge_point: string; error_count: number; student_count: number }[]
  errorReasonDistribution: { error_reason: string; count: number }[]
  studentsNeedingAttention: { student_name: string; accuracy: number; reasons: string[] }[]
  reviewTaskStats: { total: number; completed: number }
}

const CLASS_REPORT_SYSTEM_PROMPT =
  '你是一位专业的教培机构教学顾问，擅长分析班级学习数据并给出教学建议。请严格按照要求的 JSON 格式输出，所有建议必须基于提供的真实数据。'

function aggregateData(classId: number, startDate: string, endDate: string): SourceData {
  // Class info
  const classInfo = db.prepare(`
    SELECT c.name, c.subject,
      (SELECT COUNT(*) FROM students WHERE class_id = c.id) as student_count
    FROM classes c WHERE c.id = ?
  `).get(classId) as { name: string; subject: string; student_count: number }

  // Homework stats
  const hwStats = db.prepare(`
    SELECT
      COUNT(DISTINCT oh.id) as published_count
    FROM objective_homeworks oh
    WHERE oh.class_id = ?
    AND oh.created_at >= ? AND oh.created_at <= ?
  `).get(classId, startDate, endDate + ' 23:59:59') as { published_count: number }

  const submissionStats = db.prepare(`
    SELECT
      COUNT(DISTINCT os.id) as submission_count,
      ROUND(AVG(CASE WHEN os.max_score > 0 THEN os.total_score * 100.0 / os.max_score ELSE 0 END), 1) as avg_accuracy
    FROM objective_submissions os
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oh.class_id = ?
    AND os.submitted_at >= ? AND os.submitted_at <= ?
  `).get(classId, startDate, endDate + ' 23:59:59') as { submission_count: number; avg_accuracy: number }

  const studentCount = classInfo.student_count || 1
  const expectedSubmissions = hwStats.published_count * studentCount
  const submissionRate = expectedSubmissions > 0 ? Math.round((submissionStats.submission_count / expectedSubmissions) * 100) : 0

  // Top wrong questions
  const topWrongQuestions = db.prepare(`
    SELECT
      oq.question_text,
      oq.knowledge_point,
      oq.order_index as question_no,
      ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 0 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as error_rate
    FROM objective_answers oa
    JOIN objective_questions oq ON oq.id = oa.question_id
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oh.class_id = ?
    AND os.submitted_at >= ? AND os.submitted_at <= ?
    GROUP BY oq.id
    ORDER BY error_rate DESC
    LIMIT 5
  `).all(classId, startDate, endDate + ' 23:59:59') as { question_text: string; knowledge_point: string; question_no: number; error_rate: number }[]

  // Weak knowledge points
  const weakKnowledgePoints = db.prepare(`
    SELECT
      oa.knowledge_point,
      COUNT(*) as error_count,
      COUNT(DISTINCT os.student_name) as student_count
    FROM objective_answers oa
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oh.class_id = ? AND oa.is_correct = 0 AND oa.knowledge_point != ''
    AND os.submitted_at >= ? AND os.submitted_at <= ?
    GROUP BY oa.knowledge_point
    ORDER BY error_count DESC
    LIMIT 5
  `).all(classId, startDate, endDate + ' 23:59:59') as { knowledge_point: string; error_count: number; student_count: number }[]

  // Error reason distribution
  const errorReasonDistribution = db.prepare(`
    SELECT
      COALESCE(NULLIF(wqa.teacher_confirmed_error_reason, ''), wqa.primary_error_reason, '未标注') as error_reason,
      COUNT(*) as count
    FROM wrong_question_analyses wqa
    JOIN objective_answers oa ON oa.id = wqa.answer_id
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oh.class_id = ?
    AND os.submitted_at >= ? AND os.submitted_at <= ?
    GROUP BY error_reason
    ORDER BY count DESC
  `).all(classId, startDate, endDate + ' 23:59:59') as { error_reason: string; count: number }[]

  // Students needing attention
  const lowAccuracyStudents = db.prepare(`
    SELECT
      os.student_name,
      ROUND(100.0 * SUM(CASE WHEN oa.is_correct = 1 THEN 1 ELSE 0 END) / COUNT(oa.id), 1) as accuracy
    FROM objective_submissions os
    JOIN objective_answers oa ON oa.submission_id = os.id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oh.class_id = ?
    AND os.submitted_at >= ? AND os.submitted_at <= ?
    GROUP BY os.student_name
    HAVING accuracy < 60
    ORDER BY accuracy ASC
    LIMIT 10
  `).all(classId, startDate, endDate + ' 23:59:59') as { student_name: string; accuracy: number }[]

  const studentsNeedingAttention = lowAccuracyStudents.map(stu => {
    const reasons: string[] = []
    if (stu.accuracy < 50) reasons.push('正确率极低')
    else reasons.push('正确率偏低')

    const recurring = db.prepare(`
      SELECT oa.knowledge_point, COUNT(*) as c
      FROM objective_answers oa
      JOIN objective_submissions os ON os.id = oa.submission_id
      JOIN objective_homeworks oh ON oh.id = os.homework_id
      WHERE oh.class_id = ? AND os.student_name = ? AND oa.is_correct = 0 AND oa.knowledge_point != ''
      AND os.submitted_at >= ? AND os.submitted_at <= ?
      GROUP BY oa.knowledge_point HAVING c >= 3
    `).all(classId, stu.student_name, startDate, endDate + ' 23:59:59') as { knowledge_point: string; c: number }[]

    if (recurring.length > 0) reasons.push(`反复出错: ${recurring.map(r => r.knowledge_point).join('、')}`)

    return { ...stu, reasons }
  })

  // Review task stats
  const reviewStats = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN orp.created_at <= datetime('now', '-2 days', 'localtime') THEN 1 ELSE 0 END) as completed
    FROM objective_review_packages orp
    JOIN objective_answers oa ON oa.id = orp.answer_id
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    WHERE oh.class_id = ?
    AND orp.created_at >= ? AND orp.created_at <= ?
  `).get(classId, startDate, endDate + ' 23:59:59') as { total: number; completed: number }

  return {
    classInfo,
    homeworkStats: {
      published_count: hwStats.published_count,
      submission_rate: submissionRate,
      avg_accuracy: submissionStats.avg_accuracy || 0,
    },
    topWrongQuestions,
    weakKnowledgePoints,
    errorReasonDistribution,
    studentsNeedingAttention,
    reviewTaskStats: reviewStats,
  }
}

function buildPrompt(sourceData: SourceData, startDate: string, endDate: string): string {
  return `请根据以下班级学习数据，生成教学建议报告。所有建议必须基于真实数据，不要编造。

## 班级信息
- 班级名称: ${sourceData.classInfo.name}
- 学科: ${sourceData.classInfo.subject || '未设置'}
- 学生人数: ${sourceData.classInfo.student_count}
- 分析时间段: ${startDate} 至 ${endDate}

## 作业统计
- 已发布作业数: ${sourceData.homeworkStats.published_count}
- 提交率: ${sourceData.homeworkStats.submission_rate}%
- 平均正确率: ${sourceData.homeworkStats.avg_accuracy}%

## 错误率最高的题目 (Top 5)
${sourceData.topWrongQuestions.map((q, i) => `${i + 1}. [${q.knowledge_point || '未标注'}] ${q.question_text.slice(0, 100)}... 错误率: ${q.error_rate}%`).join('\n')}

## 薄弱知识点 (Top 5)
${sourceData.weakKnowledgePoints.map((wp, i) => `${i + 1}. ${wp.knowledge_point}: 错误${wp.error_count}次, 涉及${wp.student_count}名学生`).join('\n')}

## 错因分布
${sourceData.errorReasonDistribution.map(er => `- ${er.error_reason}: ${er.count}次`).join('\n')}

## 需要关注的学生
${sourceData.studentsNeedingAttention.map(s => `- ${s.student_name}: 正确率${s.accuracy}%, 原因: ${s.reasons.join(', ')}`).join('\n')}

## 复习任务完成情况
- 总复习任务: ${sourceData.reviewTaskStats.total}
- 已完成: ${sourceData.reviewTaskStats.completed}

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

// POST: 生成班级教学建议报告
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { classId, startDate, endDate, subject } = body as {
      classId: number
      startDate: string
      endDate: string
      subject?: string
    }

    if (!classId || !startDate || !endDate) {
      return NextResponse.json({ error: '缺少必要参数: classId, startDate, endDate' }, { status: 400 })
    }

    // Get class info（含 owner 校验）
    const classInfo = db.prepare('SELECT name, subject, owner_teacher_id FROM classes WHERE id = ?').get(classId) as { name: string; subject: string; owner_teacher_id?: number | null } | undefined
    if (!classInfo || !isOwnedBy(classInfo, scope)) {
      return NextResponse.json({ error: '未找到该班级' }, { status: 404 })
    }

    // Aggregate data
    const sourceData = aggregateData(classId, startDate, endDate)

    // Check if there's enough data
    if (sourceData.homeworkStats.published_count === 0) {
      return NextResponse.json({ error: '该时间段内没有作业数据，无法生成报告' }, { status: 400 })
    }

    // Call AI
    const prompt = buildPrompt(sourceData, startDate, endDate)
    let aiResult: Record<string, unknown>
    try {
      aiResult = await callAIJson({
        prompt,
        system: CLASS_REPORT_SYSTEM_PROMPT,
        maxTokens: 4000,
        temperature: 0.3,
      })
    } catch (aiError: unknown) {
      logger.error('AI 生成失败:', aiError)
      return NextResponse.json({ error: friendlyAIError(aiError) }, { status: 500 })
    }

    // Format content
    const content = formatReport(aiResult, classInfo.name, startDate, endDate)

    // Save to database
    const result = db.prepare(`
      INSERT INTO class_teaching_reports
        (class_id, class_name, subject, report_scope, start_date, end_date, source_data_json, ai_result_json, content, status, owner_teacher_id)
      VALUES (?, ?, ?, 'class_period', ?, ?, ?, ?, ?, 'draft', ?)
    `).run(
      classId,
      classInfo.name,
      subject || classInfo.subject,
      startDate,
      endDate,
      JSON.stringify(sourceData),
      JSON.stringify(aiResult),
      content,
      scope.teacherId
    )

    const report = db.prepare('SELECT * FROM class_teaching_reports WHERE id = ?').get(result.lastInsertRowid)
    return NextResponse.json(report)
  } catch (error: unknown) {
    logger.error('生成教学报告失败:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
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
