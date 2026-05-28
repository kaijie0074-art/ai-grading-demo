import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { callAIText } from '@/lib/ai'
import { buildPracticeExplainPrompt } from '@/lib/prompts'
import type { PracticeTaskItem } from '@/lib/practice-task'
import { logger } from '@/lib/logger'
import { getStudentSession } from '@/lib/student-session'
import { isBlankAnswerCorrect, normalizeChoiceAnswer } from '@/lib/answer-normalize'

/**
 * 学生提交一道练习题
 *
 * 输入：{ item_index, answer }（身份从 student_session 取）
 * 输出：
 *   { is_correct, correct_answer, ai_explanation, advance_to (next index or null if done) }
 *
 * security: 身份只信 student_session（旧版 class_id / student_name 来自 body 可任意伪造）。
 *
 * 推进规则：
 *   - 答对 → progress.current_index 推进到下一题；correct_count++；attempt_count++
 *   - 答错 → 不推进；attempt_count++（让学生原题再做）
 *   - 所有题答对 → progress.status = 'done_practice'，completed_at 填上
 *
 * 同题反复答：每次都记一条 attempt，方便后续教师看到反复次数。
 */

interface TaskRow {
  id: number
  items_json: string
}
interface ProgressRow {
  id: number
  current_index: number
  correct_count: number
  attempt_count: number
  status: string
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
  // 填空 / 未指定题型：走更宽松的 blank 归一化（兼容大小写、全半角、空白）
  return isBlankAnswerCorrect(student, standard, [])
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const body = await req.json() as {
      item_index?: number
      answer?: string
    }
    const itemIndex = body.item_index
    const answer = (body.answer || '').trim()
    if (typeof itemIndex !== 'number') return NextResponse.json({ error: '缺少 item_index' }, { status: 400 })

    const task = db.prepare(`SELECT id, items_json FROM practice_tasks WHERE id = ?`).get(params.id) as TaskRow | undefined
    if (!task) return NextResponse.json({ error: '任务不存在' }, { status: 404 })

    const progress = db.prepare(`
      SELECT id, current_index, correct_count, attempt_count, status
      FROM practice_task_progress
      WHERE task_id = ? AND student_id = ?
    `).get(task.id, session.student_id) as ProgressRow | undefined
    if (!progress) return NextResponse.json({ error: '你不在这次练习的派发名单里' }, { status: 403 })

    let items: PracticeTaskItem[] = []
    try { items = JSON.parse(task.items_json) } catch { /* ignore */ }
    if (itemIndex < 0 || itemIndex >= items.length) return NextResponse.json({ error: '题号越界' }, { status: 400 })
    const item = items[itemIndex]

    // 学生不能跳题答（必须按顺序）
    if (itemIndex !== progress.current_index) {
      return NextResponse.json({ error: '只能答当前题；不允许跳题' }, { status: 400 })
    }

    const isCorrect = compareAnswer(answer, item.standard_answer, item.question_type)

    // 找 AI 给解析（失败也不致命）
    let aiExplanation = ''
    try {
      const prompt = buildPracticeExplainPrompt({
        question: item.question_text,
        knowledge_point: item.knowledge_point,
        standard_answer: item.standard_answer,
        student_answer: answer,
        is_correct: isCorrect,
      })
      aiExplanation = await callAIText({
        prompt,
        system: '你是一位耐心、温暖的初中老师，按要求纯文本输出。',
        maxTokens: 1000,
        temperature: 0.4,
      })
    } catch (e) {
      logger.warn('[practice-task submit] AI 解析失败:', e)
    }

    // 记 attempt（attempts 表无 student_id 列，沿用 student_name 仅为审计字段；归属由 progress_id 已经锁定）
    db.prepare(`
      INSERT INTO practice_task_attempts (task_id, progress_id, student_name, item_index, phase, question_snapshot, student_answer, is_correct, ai_explanation)
      VALUES (?, ?, ?, ?, 'practice', ?, ?, ?, ?)
    `).run(
      task.id, progress.id, session.student_name, itemIndex,
      JSON.stringify(item),
      answer,
      isCorrect ? 1 : 0,
      aiExplanation || null,
    )

    // 更新 progress
    const newAttempt = progress.attempt_count + 1
    if (isCorrect) {
      const newIndex = progress.current_index + 1
      const newCorrect = progress.correct_count + 1
      const isFinished = newIndex >= items.length
      db.prepare(`
        UPDATE practice_task_progress
        SET current_index = ?, correct_count = ?, attempt_count = ?,
            status = ?, completed_at = ?, updated_at = datetime('now','localtime')
        WHERE id = ?
      `).run(
        newIndex, newCorrect, newAttempt,
        isFinished ? 'done_practice' : 'in_progress',
        isFinished ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
        progress.id,
      )
      return NextResponse.json({
        is_correct: true,
        correct_answer: item.standard_answer,
        ai_explanation: aiExplanation,
        advance_to: isFinished ? null : newIndex,
        finished_practice: isFinished,
      })
    } else {
      db.prepare(`
        UPDATE practice_task_progress
        SET attempt_count = ?, updated_at = datetime('now','localtime')
        WHERE id = ?
      `).run(newAttempt, progress.id)
      return NextResponse.json({
        is_correct: false,
        correct_answer: item.standard_answer,  // 错了也告诉答案（学生看完解析后能对照）
        ai_explanation: aiExplanation,
        advance_to: progress.current_index,
        finished_practice: false,
      })
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '提交失败' }, { status: 500 })
  }
}
