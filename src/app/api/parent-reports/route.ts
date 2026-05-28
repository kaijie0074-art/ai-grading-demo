import { NextResponse } from 'next/server'
import crypto from 'crypto'
import db from '@/lib/db'
import { buildParentReportPrompt } from '@/lib/prompts'
import { callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { logger } from '@/lib/logger'

interface CreateReportRequest {
  student_name: string
  record_ids: number[]
  period: string
}

interface GradingRecordForReport {
  id: number
  question: string
  standard_answer: string
  student_answer: string
  is_correct: number
  score: string
  primary_error_tag: string
  teacher_is_correct: number | null
  teacher_score: string | null
  teacher_primary_error_tag: string | null
  teacher_note: string | null
  review_status: string
  created_at: string
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body: CreateReportRequest = await request.json()

    if (!body.student_name || !body.record_ids || body.record_ids.length === 0 || !body.period) {
      return NextResponse.json(
        { error: '请填写所有必填字段' },
        { status: 400 }
      )
    }

    // 获取选中的批改记录
    const placeholders = body.record_ids.map(() => '?').join(',')
    const records = db.prepare(
      `SELECT * FROM grading_records WHERE id IN (${placeholders})`
    ).all(...body.record_ids) as GradingRecordForReport[]

    if (records.length !== body.record_ids.length) {
      return NextResponse.json({ error: '部分记录不存在' }, { status: 400 })
    }

    // X5: 解析 student_id —— 家长端按 student_id 过滤，不允许写 NULL。
    // 优先用 grading_records.student_id（如果该批 record 全部回填且一致）；
    // 否则按 student_name + 当前 teacher 反查 students；唯一命中才采纳，否则报错。
    type GradingRecordSidRow = { student_id: number | null; class_id: number | null }
    const sidRows = db.prepare(
      `SELECT student_id, class_id FROM grading_records WHERE id IN (${placeholders})`
    ).all(...body.record_ids) as GradingRecordSidRow[]

    const sidSet = new Set(sidRows.map(r => r.student_id).filter((v): v is number => typeof v === 'number'))
    let studentId: number | null = null
    if (sidSet.size === 1 && sidRows.every(r => r.student_id !== null)) {
      studentId = Array.from(sidSet)[0]
    } else {
      // fallback：按 name + class_id（从 grading_records 取，必须唯一）+ owner_teacher_id 反查 students
      const classIdSet = new Set(sidRows.map(r => r.class_id).filter((v): v is number => typeof v === 'number'))
      if (classIdSet.size === 1) {
        const stu = db.prepare(
          `SELECT id FROM students WHERE name = ? AND class_id = ? AND owner_teacher_id = ?`
        ).get(body.student_name, Array.from(classIdSet)[0], scope.teacherId) as { id: number } | undefined
        if (stu) studentId = stu.id
      }
      if (studentId === null) {
        // 仍然取不到：尝试只按 name + owner_teacher_id（要求结果唯一）
        const stus = db.prepare(
          `SELECT id FROM students WHERE name = ? AND owner_teacher_id = ?`
        ).all(body.student_name, scope.teacherId) as { id: number }[]
        if (stus.length === 1) studentId = stus[0].id
      }
    }

    if (studentId === null) {
      logger.error('生成家长周报：无法定位 student_id', {
        student_name: body.student_name,
        record_ids: body.record_ids,
        teacher_id: scope.teacherId,
      })
      return NextResponse.json(
        { error: '无法定位该学生（可能存在重名或学生信息缺失），请在"学生管理"里确认' },
        { status: 400 }
      )
    }

    // 调用 AI 生成周报
    const recordSummaries = records.map((r, i) => {
      const aiResult = `正误:${r.is_correct ? '正确' : '错误'}, 得分:${r.score}, 错因:${r.primary_error_tag}`
      const teacherResult = r.review_status !== 'pending'
        ? `老师判定: 正误:${r.teacher_is_correct ? '正确' : '错误'}, 得分:${r.teacher_score}, 错因:${r.teacher_primary_error_tag}`
        : '老师尚未复核'
      return `题目${i + 1}: ${r.question}\nAI批改: ${aiResult}\n${teacherResult}${r.teacher_note ? `\n老师备注: ${r.teacher_note}` : ''}`
    }).join('\n\n')
    const prompt = buildParentReportPrompt(body.student_name, body.period, recordSummaries)
    const aiDraft = await callAIText({
      prompt,
      system: '你是一位专业的教培机构老师，擅长撰写家长周报。',
      maxTokens: 2000,
      temperature: 0.3,
    })

    // 保存到数据库
    // X5: student_id 写入 —— 家长端按 student_id 过滤，不能留 NULL
    const stmt = db.prepare(`
      INSERT INTO parent_reports (student_name, student_id, record_ids, period, ai_draft, final_content, status, share_token, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?)
    `)

    const result = stmt.run(
      body.student_name,
      studentId,
      JSON.stringify(body.record_ids),
      body.period,
      aiDraft,
      aiDraft,
      crypto.randomBytes(16).toString('hex'),
      scope.teacherId
    )

    return NextResponse.json({
      id: result.lastInsertRowid,
      student_name: body.student_name,
      record_ids: body.record_ids,
      period: body.period,
      ai_draft: aiDraft,
      final_content: aiDraft,
      status: 'draft',
    })
  } catch (error: unknown) {
    logger.error('生成家长周报错误:', error)
    return NextResponse.json(
      { error: friendlyAIError(error) },
      { status: 500 }
    )
  }
}

export async function GET(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
    const url = new URL(request.url)
    const includeArchived = url.searchParams.get('include_archived') === '1'
    const where: string[] = []
    const params: unknown[] = []
    if (!includeArchived) where.push('archived = 0')
    if (!scope.isAdmin) {
      where.push('owner_teacher_id = ?')
      params.push(scope.teacherId)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const reports = db.prepare(
      `SELECT * FROM parent_reports ${whereSql} ORDER BY created_at DESC`
    ).all(...params)

    const parsed = (reports as Record<string, unknown>[]).map(r => ({
      ...r,
      record_ids: JSON.parse(r.record_ids as string),
    }))

    return NextResponse.json(parsed)
  } catch (error: unknown) {
    return apiError(error, '获取家长周报列表错误', '获取失败')
  }
}
