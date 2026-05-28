import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import {
  isBlankAnswerCorrect,
  normalizeChoiceAnswer,
} from '@/lib/answer-normalize'

/**
 * 重新跑「自动判分」逻辑，用于教师撤销改判时还原 is_correct。
 * 行为必须与 src/app/api/objective-homeworks/[id]/submit/route.ts 内的判分一致。
 */
function recomputeAutoIsCorrect(
  qType: string,
  studentAnswer: string,
  standardAnswer: string,
  acceptableAnswersRaw: string | null,
): boolean {
  const sa = (studentAnswer ?? '').trim()
  const std = (standardAnswer ?? '').trim()
  if (qType === 'choice') {
    return !!sa && normalizeChoiceAnswer(sa) === normalizeChoiceAnswer(std)
  }
  // blank
  const acceptableList = (acceptableAnswersRaw || '')
    .split('|')
    .map(s => s.trim())
    .filter(Boolean)
  return isBlankAnswerCorrect(sa, std, acceptableList)
}

// PUT: 老师复核某道题
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const { id } = params
  const body = await req.json()
  const { teacher_is_correct, teacher_score, teacher_note } = body

  // 通过 answer -> submission -> homework 反查 owner，同时拿到 question 元数据
  // （撤销改判时要重新跑自动判分把 is_correct 还原回 auto 结果）
  const answer = db.prepare(`
    SELECT
      oa.id as answer_id,
      oa.submission_id,
      oa.student_answer,
      oa.standard_answer,
      oa.score as auto_score,
      oq.question_type,
      oq.acceptable_answers,
      oq.score as question_score,
      oh.owner_teacher_id as hw_owner
    FROM objective_answers oa
    JOIN objective_submissions os ON os.id = oa.submission_id
    JOIN objective_homeworks oh ON oh.id = os.homework_id
    JOIN objective_questions oq ON oq.id = oa.question_id
    WHERE oa.id = ?
  `).get(id) as Record<string, unknown> | undefined
  if (!answer || !isOwnedBy({ owner_teacher_id: answer.hw_owner as number | null | undefined }, scope)) {
    return NextResponse.json({ error: '答题记录不存在' }, { status: 404 })
  }

  // 计算回写到 objective_answers.is_correct 的值：
  // - 教师明确改判（teacher_is_correct=true/false）：以教师判定为准，回写 is_correct
  // - 撤销改判（teacher_is_correct=undefined / null）：重新跑自动判分，还原 is_correct 到 auto 结果
  //   这样下游 wrongbook / 统计 / 家长端等所有用 is_correct 的查询都能跟着改判 / 撤销同步。
  let effectiveIsCorrect: 0 | 1
  let teacherIsCorrectColumn: 1 | 0 | null
  if (teacher_is_correct === true || teacher_is_correct === false) {
    teacherIsCorrectColumn = teacher_is_correct ? 1 : 0
    effectiveIsCorrect = teacher_is_correct ? 1 : 0
  } else {
    // 撤销 / 未传：清空 teacher_is_correct，is_correct 还原成自动判分
    teacherIsCorrectColumn = null
    const auto = recomputeAutoIsCorrect(
      answer.question_type as string,
      (answer.student_answer as string) ?? '',
      (answer.standard_answer as string) ?? '',
      (answer.acceptable_answers as string | null) ?? null,
    )
    effectiveIsCorrect = auto ? 1 : 0
  }

  db.prepare(`
    UPDATE objective_answers
    SET teacher_is_correct = ?,
        teacher_score = ?,
        teacher_note = ?,
        review_status = 'reviewed',
        is_correct = ?
    WHERE id = ?
  `).run(
    teacherIsCorrectColumn,
    teacher_score ?? null,
    teacher_note || '',
    effectiveIsCorrect,
    id
  )

  // 重新计算 submission 总分
  const submissionId = answer.submission_id as number
  const allAnswers = db.prepare(
    'SELECT score, teacher_score FROM objective_answers WHERE submission_id = ?'
  ).all(submissionId) as { score: number; teacher_score: number | null }[]
  const newTotal = allAnswers.reduce((sum, a) => sum + (a.teacher_score ?? a.score), 0)
  db.prepare('UPDATE objective_submissions SET total_score = ? WHERE id = ?').run(newTotal, submissionId)

  return NextResponse.json({ message: '复核成功' })
}
