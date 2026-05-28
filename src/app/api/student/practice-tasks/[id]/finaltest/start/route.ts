import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { pickFinaltestItems, type PracticeTaskItem, type QuestionRow } from '@/lib/practice-task'
import { buildPracticeGenQuestionsPrompt } from '@/lib/prompts'
import { callAIJson } from '@/lib/ai'
import { deepSanitizeFormula } from '@/lib/sanitize-formula'
import { logger } from '@/lib/logger'
import { getStudentSession } from '@/lib/student-session'

/**
 * 学生开始终测：返回终测题（去掉 standard_answer）。
 *
 * V2：终测题改成 **每个学生独立**（存到 progress.finaltest_items_json），
 *     重练时 /retake 会清掉这列，下次 /start 重新选题。
 *
 * 选题策略：
 *   1. 从 owner 的 questions 表选同 KP 但不在练习题里的，最多 5 道
 *   2. 不够 3 道时调 AI 补足（每个 KP 缺多少补多少）
 *
 * security: 身份只信 student_session（旧版 class_id / student_name 来自 body 可任意伪造代他人触发 AI 出题）。
 */

interface TaskRow {
  id: number
  knowledge_points: string
  items_json: string
  owner_teacher_id: number | null
  max_finaltest_attempts: number
}

interface ProgressRow {
  id: number
  status: string
  finaltest_items_json: string | null
  finaltest_attempt_count: number
}

const FINAL_MIN_QUESTIONS = 3
const FINAL_MAX_QUESTIONS = 5

async function callAIGenQuestions(kp: string, count: number, difficulty = 3): Promise<PracticeTaskItem[]> {
  if (count <= 0) return []
  const prompt = buildPracticeGenQuestionsPrompt({ knowledge_point: kp, count, difficulty })
  try {
    const parsed = await callAIJson<{ questions?: Array<{ question_text?: string; standard_answer?: string; difficulty?: number }> }>({
      prompt,
      system: '你是一位严谨的出题老师，只输出 JSON。',
      maxTokens: 2000,
      temperature: 0.4,
    })
    const arr = Array.isArray(parsed.questions) ? parsed.questions : []
    const out: PracticeTaskItem[] = []
    for (const q of arr) {
      const qt = (q.question_text || '').trim()
      const sa = (q.standard_answer || '').trim()
      if (!qt || !sa) continue
      out.push({
        question_id: null,
        knowledge_point: kp,
        question_text: qt,
        standard_answer: sa,
        difficulty: typeof q.difficulty === 'number' ? q.difficulty : difficulty,
      })
    }
    // AI 出题 sanitize：避免 [公式] / [公式N] 流到学生端做终测
    return deepSanitizeFormula(out.slice(0, count))
  } catch (e) {
    logger.warn('[finaltest start] AI 出题失败:', e)
    return []
  }
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const task = db.prepare(`
      SELECT id, knowledge_points, items_json, owner_teacher_id, max_finaltest_attempts
      FROM practice_tasks WHERE id = ?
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
    // Bug 5 (W2)：达到上限的学生不再发题
    if ((progress.finaltest_attempt_count || 0) >= maxAttempts) {
      return NextResponse.json({
        error: `已达终测次数上限（${maxAttempts} 次），无法再次开始`,
        code: 'exceeded_max_attempts',
        attempt_count: progress.finaltest_attempt_count,
        max_attempts: maxAttempts,
      }, { status: 403 })
    }

    // Bug 5 (W2)：已经失败过的学生（finaltest_attempt_count > 0）再次 start 必须换题，
    // 防止靠记上一次的答案蒙对。第一次 start 时复用语义保持原样（同一会话内多次拉题不换）。
    let finaltestItems: PracticeTaskItem[] = []
    let previousItems: PracticeTaskItem[] = []
    if (progress.finaltest_items_json) {
      try { previousItems = JSON.parse(progress.finaltest_items_json) } catch { /* ignore */ }
    }
    const mustReroll = (progress.finaltest_attempt_count || 0) > 0
    // Wave4 X2：标记本次返回的题集是否来自"题库枯竭 + AI 失败"的兜底分支。
    // 复用上次题集（!mustReroll 分支）不算 exhausted；只有真正触发 fallback 才置 true。
    let exhausted = false
    if (!mustReroll) {
      finaltestItems = previousItems
    }

    if (finaltestItems.length === 0) {
      // 生成新一套
      let kps: string[] = []
      try { kps = JSON.parse(task.knowledge_points) } catch { /* ignore */ }
      let practiceItems: PracticeTaskItem[] = []
      try { practiceItems = JSON.parse(task.items_json) } catch { /* ignore */ }
      const excludeIds = new Set<number>(
        practiceItems.map(i => i.question_id).filter((x): x is number => typeof x === 'number')
      )
      // Bug 5 (W2)：失败重考时，把上一次终测出过的题也排除掉，强制换题。
      if (mustReroll) {
        for (const it of previousItems) {
          if (typeof it.question_id === 'number') excludeIds.add(it.question_id)
        }
      }

      // 拉同 KP 题库
      const placeholders = kps.map(() => '?').join(',')
      const qWhere: string[] = [`archived = 0`, `knowledge_point IN (${placeholders})`]
      const qParams: unknown[] = [...kps]
      if (task.owner_teacher_id != null) {
        qWhere.push('(owner_teacher_id = ? OR owner_teacher_id IS NULL)')
        qParams.push(task.owner_teacher_id)
      }
      const questions = db.prepare(`
        SELECT id, subject, grade, knowledge_point, question_text, standard_answer, difficulty, archived
        FROM questions WHERE ${qWhere.join(' AND ')}
      `).all(...qParams) as QuestionRow[]

      finaltestItems = pickFinaltestItems(questions, kps, excludeIds, 1, FINAL_MAX_QUESTIONS)

      // 题库不够最低数量 → 调 AI 补
      if (finaltestItems.length < FINAL_MIN_QUESTIONS) {
        const needTotal = FINAL_MIN_QUESTIONS - finaltestItems.length
        // 把缺口平均分到各 KP
        const perKpNeed = Math.max(1, Math.ceil(needTotal / kps.length))
        for (const kp of kps) {
          if (finaltestItems.length >= FINAL_MIN_QUESTIONS) break
          const have = finaltestItems.filter(i => i.knowledge_point === kp).length
          const want = Math.max(0, perKpNeed - have)
          if (want === 0) continue
          const generated = await callAIGenQuestions(kp, want)
          for (const g of generated) {
            if (finaltestItems.length >= FINAL_MAX_QUESTIONS) break
            finaltestItems.push(g)
          }
        }
      }

      // 兜底：题库枯竭 + AI 也没补出 → 复用历史题目，但打乱顺序，避免直接照搬上次原题序列。
      // Bug 5：mustReroll 情况下宁可让学生面对乱序的旧题也不退回"和上次一模一样"。
      // Wave4 X2：标记 exhausted=true，前端可读这个字段提示"由于题库不足，本轮题目与上次有重叠"。
      if (finaltestItems.length === 0) {
        const fallback = mustReroll && previousItems.length > 0 ? previousItems : practiceItems
        finaltestItems = [...fallback].sort(() => Math.random() - 0.5).slice(0, FINAL_MIN_QUESTIONS)
        exhausted = true
      }

      // 存到 per-progress
      db.prepare(`
        UPDATE practice_task_progress
        SET finaltest_items_json = ?, updated_at = datetime('now','localtime')
        WHERE id = ?
      `).run(JSON.stringify(finaltestItems), progress.id)
    }

    // 返回去掉答案的版本
    const safeItems = finaltestItems.map(it => ({
      question_id: it.question_id,
      knowledge_point: it.knowledge_point,
      question_text: it.question_text,
      difficulty: it.difficulty,
      question_type: it.question_type,
      options: it.options,
    }))
    return NextResponse.json({
      items: safeItems,
      total: safeItems.length,
      ai_generated_count: finaltestItems.filter(it => it.question_id === null).length,
      // Bug 5 (W2)：剩余次数信息给前端展示
      attempt_count: progress.finaltest_attempt_count || 0,
      max_attempts: maxAttempts,
      remaining_attempts: Math.max(0, maxAttempts - (progress.finaltest_attempt_count || 0)),
      rerolled: mustReroll,
      // Wave4 X2：题库枯竭 fallback 触发标志（题库不足 + AI 未能补足，退回了乱序旧题）
      exhausted,
    })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '获取终测失败' }, { status: 500 })
  }
}
