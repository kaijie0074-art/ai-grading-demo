import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import {
  expandQuestions,
  compareAnswer,
  type AnswerSheetConfig,
} from '@/lib/answer-sheet'

/**
 * 答题卡批改情况统计
 *
 * 返回：
 *   {
 *     answer_sheet: { id, paper_name, template_id, class_id, class_name, created_at },
 *     overview: { scan_count, gradable, max_score, avg_score, avg_accuracy },
 *     per_question: [
 *       {
 *         no, type, correct_answer, knowledge_point,
 *         total, correct, wrong, unanswered, accuracy,
 *         answer_distribution: { "A": [{ name, scan_id }, ...], ... },
 *         wrong_students: [{ name, student_answer, scan_id }, ...]
 *       }
 *     ],
 *     by_knowledge_point: [{ kp, total_questions, total_attempts, correct, accuracy }],
 *     scans: [{ id, student_name, score, total, created_at }],  // 简表，给前端列表用
 *   }
 */

interface AnswerSheetRow {
  id: number
  template_id: string
  paper_name: string
  config_json: string
  owner_teacher_id: number | null
  created_at: string
}

interface ScanRow {
  id: number
  student_id: number | null
  student_name: string | null
  recognized_answers: string
  score: number
  total: number
  status: string
  created_at: string
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT * FROM answer_sheets WHERE id = ?`).get(params.id) as AnswerSheetRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
  }

  let config: AnswerSheetConfig
  try { config = JSON.parse(row.config_json) } catch {
    return NextResponse.json({ error: '答题卡配置损坏' }, { status: 500 })
  }

  // 只看成功的扫描
  const scans = db.prepare(`
    SELECT id, student_id, student_name, recognized_answers, score, total, status, created_at
    FROM answer_sheet_scans
    WHERE answer_sheet_id = ? AND status = 'done'
    ORDER BY created_at DESC
  `).all(row.id) as ScanRow[]

  const expanded = expandQuestions(config)
  const correctAnswers = config.correct_answers || {}
  const kpoints = config.knowledge_points || {}

  // 每题统计
  const perQuestion = expanded.map(q => {
    const ref = (correctAnswers[q.no] || '').trim()
    const dist: Record<string, { name: string; scan_id: number }[]> = {}
    const wrongStudents: { name: string; student_answer: string; scan_id: number }[] = []
    let correctCnt = 0, wrongCnt = 0, unansweredCnt = 0

    for (const s of scans) {
      let ans = ''
      try {
        const obj = JSON.parse(s.recognized_answers) as Record<string, string>
        ans = (obj[String(q.no)] || '').trim()
      } catch { /* ignore */ }

      const name = s.student_name || `(扫描 #${s.id})`
      if (!ans) {
        unansweredCnt++
        const key = '__UNANSWERED__'
        if (!dist[key]) dist[key] = []
        dist[key].push({ name, scan_id: s.id })
        continue
      }

      // 分布按学生答案分组
      if (!dist[ans]) dist[ans] = []
      dist[ans].push({ name, scan_id: s.id })

      if (ref) {
        if (compareAnswer(q.type, ref, ans)) correctCnt++
        else {
          wrongCnt++
          wrongStudents.push({ name, student_answer: ans, scan_id: s.id })
        }
      }
    }

    const graded = ref ? (correctCnt + wrongCnt) : 0
    const accuracy = graded > 0 ? Math.round((correctCnt / graded) * 1000) / 10 : 0

    return {
      no: q.no,
      type: q.type,
      correct_answer: ref,
      knowledge_point: kpoints[q.no] || '',
      total: scans.length,
      correct: correctCnt,
      wrong: wrongCnt,
      unanswered: unansweredCnt,
      accuracy,
      answer_distribution: dist,
      wrong_students: wrongStudents,
    }
  })

  // 按知识点汇总
  const kpAgg: Record<string, { kp: string; total_questions: Set<number>; total_attempts: number; correct: number }> = {}
  for (const pq of perQuestion) {
    const kp = pq.knowledge_point
    if (!kp) continue
    if (!kpAgg[kp]) kpAgg[kp] = { kp, total_questions: new Set(), total_attempts: 0, correct: 0 }
    kpAgg[kp].total_questions.add(pq.no)
    kpAgg[kp].total_attempts += (pq.correct + pq.wrong)
    kpAgg[kp].correct += pq.correct
  }
  const byKnowledgePoint = Object.values(kpAgg).map(g => ({
    kp: g.kp,
    total_questions: g.total_questions.size,
    total_attempts: g.total_attempts,
    correct: g.correct,
    accuracy: g.total_attempts > 0 ? Math.round((g.correct / g.total_attempts) * 1000) / 10 : 0,
  })).sort((a, b) => a.accuracy - b.accuracy)

  // 概览
  const scanCount = scans.length
  const gradableQuestions = expanded.filter(q => !!(correctAnswers[q.no] || '').trim()).length
  const totalGradedAttempts = perQuestion.reduce((s, p) => s + p.correct + p.wrong, 0)
  const totalCorrect = perQuestion.reduce((s, p) => s + p.correct, 0)
  const avgAccuracy = totalGradedAttempts > 0 ? Math.round((totalCorrect / totalGradedAttempts) * 1000) / 10 : 0
  const avgScore = scanCount > 0
    ? Math.round((scans.reduce((s, x) => s + x.score, 0) / scanCount) * 10) / 10
    : 0

  return NextResponse.json({
    answer_sheet: {
      id: row.id,
      template_id: row.template_id,
      paper_name: row.paper_name,
      class_id: config.class_id ?? null,
      class_name: config.class_name || '',
      created_at: row.created_at,
      total_questions: expanded.length,
    },
    overview: {
      scan_count: scanCount,
      gradable_questions: gradableQuestions,
      max_score: gradableQuestions,
      avg_score: avgScore,
      avg_accuracy: avgAccuracy,
    },
    per_question: perQuestion,
    by_knowledge_point: byKnowledgePoint,
    scans: scans.map(s => ({
      id: s.id,
      student_name: s.student_name,
      score: s.score,
      total: s.total,
      created_at: s.created_at,
    })),
  })
}
