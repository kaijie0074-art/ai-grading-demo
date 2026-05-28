import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import {
  expandQuestions,
  compareAnswer,
  type AnswerSheetConfig,
} from '@/lib/answer-sheet'

interface AnswerSheetRow {
  id: number
  config_json: string
  owner_teacher_id: number | null
}

interface ScanRow {
  id: number
  answer_sheet_id: number
  owner_teacher_id: number | null
}

// item 6: 答题卡扫描人工订正
// PATCH { answers: Record<questionNo, studentAnswer> }
// 教师订正 AI 低置信度（或识别错误）的答案后，按标准答案重新判分并落库。
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string; scanId: string } },
) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  try {
    const sheet = db
      .prepare(`SELECT id, config_json, owner_teacher_id FROM answer_sheets WHERE id = ?`)
      .get(params.id) as AnswerSheetRow | undefined
    if (!sheet || !isOwnedBy(sheet, scope)) {
      return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
    }

    const scan = db
      .prepare(`SELECT id, answer_sheet_id, owner_teacher_id FROM answer_sheet_scans WHERE id = ?`)
      .get(params.scanId) as ScanRow | undefined
    if (!scan || scan.answer_sheet_id !== sheet.id || !isOwnedBy(scan, scope)) {
      return NextResponse.json({ error: '扫描记录不存在' }, { status: 404 })
    }

    let config: AnswerSheetConfig
    try {
      config = JSON.parse(sheet.config_json)
    } catch {
      return NextResponse.json({ error: '答题卡配置损坏' }, { status: 500 })
    }

    const body = (await req.json().catch(() => ({}))) as { answers?: Record<string, unknown> }
    const rawAnswers = body.answers
    if (!rawAnswers || typeof rawAnswers !== 'object') {
      return NextResponse.json({ error: '请提供订正后的答案' }, { status: 400 })
    }

    // 按订正后的学生答案重新判分
    const expanded = expandQuestions(config)
    const correct = config.correct_answers || {}
    const answers: Record<string, string> = {}
    let score = 0
    let gradable = 0
    const perQuestion: Array<{
      no: number
      type: string
      student: string
      correct: string
      is_correct: boolean | null
    }> = []
    for (const q of expanded) {
      const raw = rawAnswers[String(q.no)]
      const student = (typeof raw === 'string' ? raw : '').trim()
      answers[String(q.no)] = student
      const ref = (correct[q.no] || '').trim()
      let ok: boolean | null = null
      if (ref) {
        gradable++
        ok = compareAnswer(q.type, ref, student)
        if (ok) score++
      }
      perQuestion.push({ no: q.no, type: q.type, student, correct: ref, is_correct: ok })
    }

    db.prepare(`
      UPDATE answer_sheet_scans
      SET recognized_answers = ?, per_question_json = ?, score = ?, total = ?,
          corrected_at = datetime('now','localtime')
      WHERE id = ?
    `).run(JSON.stringify(answers), JSON.stringify(perQuestion), score, gradable, scan.id)

    return NextResponse.json({
      id: scan.id,
      answers,
      per_question: perQuestion,
      score,
      gradable,
      total: expanded.length,
      corrected: true,
    })
  } catch (error) {
    return apiError(error, '答题卡订正错误', '订正失败')
  }
}
