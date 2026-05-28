import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { friendlyAIError } from '@/lib/ai-error'
import { callAIText } from '@/lib/ai'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { logger } from '@/lib/logger'

// POST: 生成 AI 跟进建议
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const body = await req.json()
  const { studentId, range } = body as { studentId: number; range?: string }

  if (!studentId) {
    return NextResponse.json({ error: '缺少学生ID' }, { status: 400 })
  }

  const student = db.prepare(`
    SELECT s.id, s.name, s.class_id, s.owner_teacher_id, c.name AS class_name
    FROM students s
    LEFT JOIN classes c ON c.id = s.class_id
    WHERE s.id = ?
  `).get(studentId) as Record<string, unknown> | undefined

  if (!student || !isOwnedBy(student as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '未找到该学生' }, { status: 404 })
  }

  const sName = student.name as string
  const sClassId = student.class_id as number

  // 计算时间范围
  let dateFilter = ''
  if (range === '7d') {
    dateFilter = "AND s.submitted_at >= datetime('now', '-7 days', 'localtime')"
  } else if (range === '30d') {
    dateFilter = "AND s.submitted_at >= datetime('now', '-30 days', 'localtime')"
  }

  // 获取提交记录
  const submissions = db.prepare(`
    SELECT s.id, s.total_score, s.max_score, s.submitted_at
    FROM objective_submissions s
    LEFT JOIN objective_homeworks h ON h.id = s.homework_id
    WHERE s.student_name = ? ${sClassId ? 'AND h.class_id = ?' : ''} ${dateFilter}
    ORDER BY s.submitted_at DESC
  `).all(...(sClassId ? [sName, sClassId] : [sName])) as Record<string, unknown>[]

  if (submissions.length === 0) {
    return NextResponse.json({ error: '该学生暂无作业数据，无法生成建议' }, { status: 400 })
  }

  const submissionIds = submissions.map(s => s.id as number)
  const placeholders = submissionIds.map(() => '?').join(',')

  // 获取薄弱知识点
  const weakRows = db.prepare(`
    SELECT a.knowledge_point,
      COUNT(*) as total_count,
      SUM(CASE WHEN a.is_correct = 0 THEN 1 ELSE 0 END) as wrong_count
    FROM objective_answers a
    WHERE a.submission_id IN (${placeholders}) AND a.knowledge_point != ''
    GROUP BY a.knowledge_point
    HAVING wrong_count > 0
    ORDER BY wrong_count DESC
    LIMIT 5
  `).all(...submissionIds) as Record<string, unknown>[]

  // 获取错题详情
  const wrongAnswers = db.prepare(`
    SELECT a.knowledge_point, a.student_answer, a.standard_answer,
      q.question_text, q.question_type
    FROM objective_answers a
    JOIN objective_questions q ON q.id = a.question_id
    WHERE a.submission_id IN (${placeholders}) AND a.is_correct = 0
    ORDER BY a.id DESC
    LIMIT 10
  `).all(...submissionIds) as Record<string, unknown>[]

  // 计算正确率
  const answerStats = db.prepare(`
    SELECT COUNT(*) as total, SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END) as correct
    FROM objective_answers WHERE submission_id IN (${placeholders})
  `).get(...submissionIds) as { total: number; correct: number }
  const avgAccuracy = answerStats.total > 0 ? Math.round((answerStats.correct / answerStats.total) * 100) : 0

  // 构建提示词
  const weakPointsText = weakRows.map(w =>
    `- ${w.knowledge_point}: 错误${w.wrong_count}次/共${w.total_count}次`
  ).join('\n')

  const wrongText = wrongAnswers.slice(0, 5).map(w =>
    `- [${w.question_type === 'choice' ? '选择' : '填空'}] ${w.question_text}\n  学生答: ${w.student_answer} | 正确答: ${w.standard_answer}`
  ).join('\n')

  const prompt = `你是一位专业的教培机构老师，需要为以下学生生成学习跟进建议。

# 学生信息
- 姓名: ${sName}
- 班级: ${student.class_name || '未分配'}
- 统计范围: ${range === '7d' ? '近7天' : range === '30d' ? '近30天' : '全部'}

# 学习数据
- 完成作业次数: ${submissions.length}
- 平均正确率: ${avgAccuracy}%
- 总答题数: ${answerStats.total}
- 正确数: ${answerStats.correct}

# 薄弱知识点
${weakPointsText || '暂无明显薄弱知识点'}

# 典型错题
${wrongText || '暂无错题'}

# 生成要求

请生成学习跟进建议，包含以下部分：

1. **整体评价**: 对学生近期学习状态的简要评价（2-3句话）
2. **薄弱点分析**: 分析主要薄弱知识点和错误模式（3-4句话）
3. **跟进建议**: 具体的教学跟进措施（4-5条，每条1-2句话）
4. **家长沟通建议**: 如何与家长沟通学生情况（2-3句话）

请直接输出以上内容，使用纯文本格式，每个部分用小标题。总字数控制在300-500字。`

  let suggestion = ''
  try {
    suggestion = await callAIText({
      prompt,
      system: '你是一位专业的教培机构老师，擅长分析学生学习情况并给出跟进建议。',
      maxTokens: 2000,
      temperature: 0.7,
    })
  } catch (err) {
    logger.error('AI suggestion generation error:', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }

  if (!suggestion) {
    return NextResponse.json({ error: 'AI 返回内容为空' }, { status: 500 })
  }

  return NextResponse.json({ suggestion })
}
