import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import type { PracticeTaskItem } from '@/lib/practice-task'
import { getStudentSession } from '@/lib/student-session'
import { isBlankAnswerCorrect, normalizeChoiceAnswer } from '@/lib/answer-normalize'

/**
 * 学生一次性提交终测全部答案 → 算分 → 更新 status。
 *
 * 输入：{ answers: { [item_index]: string } }（身份从 student_session 取）
 * 输出：{ score, total, passed, threshold, per_question: [{no, is_correct, student_answer, correct_answer}] }
 *
 * security: 身份只信 student_session（旧版 class_id / student_name 来自 body 可任意伪造代他人交终测）。
 */

interface TaskRow {
  id: number
  pass_threshold: number
  max_finaltest_attempts: number
}
interface ProgressRow {
  id: number
  status: string
  finaltest_items_json: string | null
  finaltest_attempt_count: number
}

/**
 * 判分调用 src/lib/answer-normalize.ts 的统一 helper，与 objective_homeworks / 答题卡判分行为对齐：
 *   - question_type === 'choice' | 'judge' → normalizeChoiceAnswer（trim + toUpperCase）
 *   - 其余（'blank' 或缺省）            → isBlankAnswerCorrect（全角→半角、去空白、小写）
 * 历史上这里本地 normalize 还会吞掉中英文标点，与主路径不一致，已移除。
 */
function compareAnswer(student: string, standard: string, questionType?: string): boolean {
  if (!standard || !student) return false
  if (questionType === 'choice' || questionType === 'judge') {
    const a = normalizeChoiceAnswer(student)
    const b = normalizeChoiceAnswer(standard)
    return !!a && !!b && a === b
  }
  return isBlankAnswerCorrect(student, standard, [])
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const body = await req.json() as {
      answers?: Record<string, string>
    }
    const answers = body.answers || {}

    const task = db.prepare(`
      SELECT id, pass_threshold, max_finaltest_attempts FROM practice_tasks WHERE id = ?
    `).get(params.id) as TaskRow | undefined
    if (!task) return NextResponse.json({ error: '任务不存在' }, { status: 404 })
    const maxAttempts = Math.max(1, task.max_finaltest_attempts || 3)

    const progress = db.prepare(`
      SELECT id, status, finaltest_items_json, finaltest_attempt_count FROM practice_task_progress
      WHERE task_id = ? AND student_id = ?
    `).get(task.id, session.student_id) as ProgressRow | undefined
    if (!progress) return NextResponse.json({ error: '你不在这次练习的派发名单里' }, { status: 403 })
    if (progress.status !== 'done_practice' && progress.status !== 'failed_final') {
      return NextResponse.json({ error: '需要先完成练习再做终测' }, { status: 400 })
    }
    if (!progress.finaltest_items_json) {
      return NextResponse.json({ error: '终测尚未生成，请先点开始终测' }, { status: 400 })
    }
    // Bug 5 (W2)：达到上限的不让再提交，防止"无限重刷蒙答案"。
    if ((progress.finaltest_attempt_count || 0) >= maxAttempts) {
      return NextResponse.json({
        error: `已达终测次数上限（${maxAttempts} 次），无法再次提交`,
        code: 'exceeded_max_attempts',
        attempt_count: progress.finaltest_attempt_count,
        max_attempts: maxAttempts,
      }, { status: 403 })
    }

    let items: PracticeTaskItem[] = []
    try { items = JSON.parse(progress.finaltest_items_json) } catch { /* ignore */ }

    // 判分（纯计算，无 DB 写入）
    const perQuestion: Array<{ no: number; is_correct: boolean; student_answer: string; correct_answer: string }> = []
    let correctCount = 0
    const attemptRows: Array<{ idx: number; item: PracticeTaskItem; studentAns: string; isOk: boolean }> = []
    items.forEach((item, idx) => {
      const studentAns = (answers[String(idx)] || '').trim()
      const isOk = compareAnswer(studentAns, item.standard_answer, item.question_type)
      if (isOk) correctCount++
      perQuestion.push({
        no: idx + 1,
        is_correct: isOk,
        student_answer: studentAns,
        correct_answer: item.standard_answer,
      })
      attemptRows.push({ idx, item, studentAns, isOk })
    })

    const score = items.length > 0 ? Math.round((correctCount / items.length) * 100) : 0
    const passed = score >= task.pass_threshold
    const status = passed ? 'passed' : 'failed_final'

    // 严重 #2 (Wave4 X2)：事务内重读 finaltest_attempt_count 二次校验，
    // 防止双击 / 重试 / 抖动导致两次并发提交同时通过外层 L69 检查、最终 +2。
    // better-sqlite3 db.transaction 隐式 BEGIN IMMEDIATE，保证写锁串行化。
    const insertAttempt = db.prepare(`
      INSERT INTO practice_task_attempts (task_id, progress_id, student_name, item_index, phase, question_snapshot, student_answer, is_correct)
      VALUES (?, ?, ?, ?, 'final', ?, ?, ?)
    `)
    const updateProgress = db.prepare(`
      UPDATE practice_task_progress
      SET finaltest_score = ?, finaltest_passed = ?, status = ?,
          finaltest_attempt_count = ?,
          updated_at = datetime('now','localtime')
      WHERE id = ?
    `)
    const readProgressForUpdate = db.prepare(`
      SELECT finaltest_attempt_count FROM practice_task_progress WHERE id = ?
    `)

    type CommitResult =
      | { ok: true; newAttemptCount: number }
      | { ok: false; reason: 'exceeded_max_attempts'; attemptCount: number }

    const commit = db.transaction((): CommitResult => {
      const fresh = readProgressForUpdate.get(progress.id) as { finaltest_attempt_count: number } | undefined
      const currentCount = fresh?.finaltest_attempt_count || 0
      if (currentCount >= maxAttempts) {
        return { ok: false, reason: 'exceeded_max_attempts', attemptCount: currentCount }
      }
      for (const r of attemptRows) {
        insertAttempt.run(task.id, progress.id, session.student_name, r.idx, JSON.stringify(r.item), r.studentAns, r.isOk ? 1 : 0)
      }
      const nextCount = currentCount + 1
      updateProgress.run(score, passed ? 1 : 0, status, nextCount, progress.id)
      return { ok: true, newAttemptCount: nextCount }
    })

    const result = commit()
    if (!result.ok) {
      return NextResponse.json({
        error: `已达终测次数上限（${maxAttempts} 次），无法再次提交`,
        code: 'exceeded_max_attempts',
        attempt_count: result.attemptCount,
        max_attempts: maxAttempts,
      }, { status: 403 })
    }
    const newAttemptCount = result.newAttemptCount
    const remainingAttempts = Math.max(0, maxAttempts - newAttemptCount)

    return NextResponse.json({
      score,
      total: items.length,
      correct_count: correctCount,
      passed,
      threshold: task.pass_threshold,
      per_question: perQuestion,
      // Bug 5 (W2)：让前端展示剩余次数
      attempt_count: newAttemptCount,
      max_attempts: maxAttempts,
      remaining_attempts: remainingAttempts,
    })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '提交失败' }, { status: 500 })
  }
}
