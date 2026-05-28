import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { pickItems, type QuestionRow } from '@/lib/practice-task'
import type { AnswerSheetConfig } from '@/lib/answer-sheet'

/**
 * 从答题卡 stats 一键派发专项练习。
 *
 * 输入：
 *   {
 *     answer_sheet_id: number,
 *     knowledge_points: string[],
 *     student_names: string[],
 *     questions_per_kp: number (1-5),
 *     deadline?: string,
 *     title?: string,
 *   }
 *
 * 选题策略：
 *   1. 优先从 owner_teacher_id 的 questions 表按 knowledge_point 抽题
 *   2. 不足时本期不调 AI（V1 简化），返回提示让老师补题库
 *
 * 同时为每个 student_name 创建 progress 行。
 */

interface CreateBody {
  answer_sheet_id: number
  knowledge_points: string[]
  student_names: string[]
  questions_per_kp?: number
  deadline?: string | null
  title?: string
}

interface AnswerSheetRow {
  id: number
  paper_name: string
  config_json: string
  owner_teacher_id: number | null
}

export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  try {
    const body = await req.json() as CreateBody
    const sheetId = body.answer_sheet_id
    if (!Number.isInteger(sheetId)) return NextResponse.json({ error: 'answer_sheet_id 必填' }, { status: 400 })
    const kps = Array.isArray(body.knowledge_points) ? body.knowledge_points.filter(s => typeof s === 'string' && s.trim()) : []
    if (kps.length === 0) return NextResponse.json({ error: '请至少选一个知识点' }, { status: 400 })
    const studentNames = Array.isArray(body.student_names) ? body.student_names.filter(s => typeof s === 'string' && s.trim()) : []
    if (studentNames.length === 0) return NextResponse.json({ error: '请至少选一个学生' }, { status: 400 })
    const perKp = Math.max(1, Math.min(5, body.questions_per_kp || 3))

    // owner 校验 + 拿答题卡上下文（要 class_id / class_name）
    const sheet = db.prepare(`SELECT id, paper_name, config_json, owner_teacher_id FROM answer_sheets WHERE id = ?`).get(sheetId) as AnswerSheetRow | undefined
    if (!sheet || !isOwnedBy(sheet as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
    }
    let cfg: AnswerSheetConfig
    try { cfg = JSON.parse(sheet.config_json) } catch {
      return NextResponse.json({ error: '答题卡配置损坏' }, { status: 500 })
    }

    // 拉题库，owner-scoped
    const qWhere: string[] = ['archived = 0']
    const qParams: unknown[] = []
    if (!scope.isAdmin) {
      qWhere.push('owner_teacher_id = ?')
      qParams.push(scope.teacherId)
    }
    // 简单按 KP 过滤
    const placeholders = kps.map(() => '?').join(',')
    qWhere.push(`knowledge_point IN (${placeholders})`)
    qParams.push(...kps)
    const questions = db.prepare(`
      SELECT id, subject, grade, knowledge_point, question_text, standard_answer, difficulty, archived
      FROM questions
      WHERE ${qWhere.join(' AND ')}
    `).all(...qParams) as QuestionRow[]

    const items = pickItems(questions, kps, perKp)
    if (items.length === 0) {
      const kpList = kps.join('、')
      return NextResponse.json({
        error: `题库里没有这些知识点的题目（${kpList}）。请先在「题库」里上传或新建相应知识点的题，再回来派任务。`,
      }, { status: 400 })
    }

    // 统计每个 KP 实际抽到几题，让前端展示
    const perKpStats: Record<string, number> = {}
    for (const it of items) perKpStats[it.knowledge_point] = (perKpStats[it.knowledge_point] || 0) + 1
    const lowKps = kps.filter(kp => (perKpStats[kp] || 0) < perKp)

    const title = (body.title && body.title.trim()) || `${sheet.paper_name} · 薄弱知识点专项`
    const info = db.prepare(`
      INSERT INTO practice_tasks (title, class_id, class_name, source_type, source_id, knowledge_points, items_json, deadline, owner_teacher_id)
      VALUES (?, ?, ?, 'answer_sheet', ?, ?, ?, ?, ?)
    `).run(
      title,
      cfg.class_id ?? null,
      cfg.class_name || '',
      sheet.id,
      JSON.stringify(kps),
      JSON.stringify(items),
      body.deadline || null,
      scope.teacherId,
    )
    const taskId = Number(info.lastInsertRowid)

    // 为每个学生建 progress
    const insertProgress = db.prepare(`
      INSERT OR IGNORE INTO practice_task_progress (task_id, student_id, student_name, class_id)
      VALUES (?, ?, ?, ?)
    `)
    let studentId: number | null = null
    for (const name of studentNames) {
      // 尝试匹配 cfg.students 拿 student_id
      const matched = cfg.students?.find(s => s.name === name)
      studentId = matched?.id ?? null
      insertProgress.run(taskId, studentId, name, cfg.class_id ?? 0)
    }

    return NextResponse.json({
      id: taskId,
      item_count: items.length,
      per_kp_stats: perKpStats,
      kps_with_few_questions: lowKps,
      student_count: studentNames.length,
    })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '创建失败' }, { status: 500 })
  }
}
