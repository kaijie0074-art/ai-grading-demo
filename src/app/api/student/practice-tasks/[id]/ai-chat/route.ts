import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { buildPracticeChatPrompt } from '@/lib/prompts'
import { callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import type { PracticeTaskItem } from '@/lib/practice-task'
import { getStudentSession } from '@/lib/student-session'

/**
 * 学生在练习页针对当前题向 AI 多轮提问
 *
 * 输入：{
 *   item_index, phase ('practice'|'final'),
 *   history: [{ role, content }],
 *   new_message,
 * }  身份从 student_session 取
 * 输出：{ reply }
 *
 * security: 身份只信 student_session（旧版 class_id / student_name 来自 body 可任意伪造代他人问 AI）。
 */

interface TaskRow {
  id: number
  items_json: string
}
interface ProgressRow {
  id: number
  finaltest_items_json: string | null
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })

    const body = await req.json() as {
      item_index?: number
      phase?: 'practice' | 'final'
      history?: Array<{ role: 'user' | 'assistant'; content: string }>
      new_message?: string
    }
    const idx = body.item_index
    const phase = body.phase || 'practice'
    const history = Array.isArray(body.history) ? body.history.slice(-10) : []  // 限制最近 10 条
    const newMsg = (body.new_message || '').trim()
    if (typeof idx !== 'number' || idx < 0) return NextResponse.json({ error: '缺少 item_index' }, { status: 400 })
    if (!newMsg) return NextResponse.json({ error: '消息不能为空' }, { status: 400 })

    const task = db.prepare(`SELECT id, items_json FROM practice_tasks WHERE id = ?`).get(params.id) as TaskRow | undefined
    if (!task) return NextResponse.json({ error: '任务不存在' }, { status: 404 })

    const progress = db.prepare(`
      SELECT id, finaltest_items_json FROM practice_task_progress
      WHERE task_id = ? AND student_id = ?
    `).get(task.id, session.student_id) as ProgressRow | undefined
    if (!progress) return NextResponse.json({ error: '你不在这次练习的派发名单里' }, { status: 403 })

    // 找题目（练习 / 终测各自一套）
    let items: PracticeTaskItem[] = []
    if (phase === 'final') {
      if (!progress.finaltest_items_json) return NextResponse.json({ error: '终测题尚未生成' }, { status: 400 })
      try { items = JSON.parse(progress.finaltest_items_json) } catch { /* ignore */ }
    } else {
      try { items = JSON.parse(task.items_json) } catch { /* ignore */ }
    }
    if (idx >= items.length) return NextResponse.json({ error: '题号越界' }, { status: 400 })
    const item = items[idx]

    // 拿这道题学生最近一次答题 + AI 解析
    const latestAttempt = db.prepare(`
      SELECT student_answer, ai_explanation FROM practice_task_attempts
      WHERE progress_id = ? AND item_index = ? AND phase = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(progress.id, idx, phase) as { student_answer: string | null; ai_explanation: string | null } | undefined

    const prompt = buildPracticeChatPrompt({
      question: item.question_text,
      knowledge_point: item.knowledge_point,
      standard_answer: item.standard_answer,
      student_answer: latestAttempt?.student_answer || '',
      ai_explanation: latestAttempt?.ai_explanation || '',
      history,
      new_message: newMsg,
    })
    const reply = await callAIText({
      prompt,
      system: '你是一位耐心的初中老师，按要求输出纯文本。',
      maxTokens: 600,
      temperature: 0.5,
    })
    if (!reply) return NextResponse.json({ error: 'AI 返回空' }, { status: 500 })

    return NextResponse.json({ reply })
  } catch (err) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
