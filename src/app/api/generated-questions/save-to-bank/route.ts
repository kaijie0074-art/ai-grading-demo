import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// POST: 将生成的同类题保存到题库
export async function POST(request: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()
    const { question_ids } = body

    if (!question_ids || !Array.isArray(question_ids) || question_ids.length === 0) {
      return NextResponse.json({ error: '请至少选择一道题目' }, { status: 400 })
    }

    // 写入 owner_teacher_id 保证题库数据隔离
    const insertStmt = db.prepare(`
      INSERT INTO questions (subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors, status, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
    `)

    const updateStmt = db.prepare(`
      UPDATE generated_similar_questions SET status = 'saved_to_bank', updated_at = datetime('now','localtime') WHERE id = ?
    `)

    let savedCount = 0
    const saveMany = db.transaction((ids: number[]) => {
      for (const qid of ids) {
        const q = db.prepare(`
          SELECT g.*, ei.owner_teacher_id, ei.subject AS ei_subject, ei.grade AS ei_grade
          FROM generated_similar_questions g
          JOIN exam_imports ei ON ei.id = g.exam_import_id
          WHERE g.id = ?
        `).get(qid) as Record<string, unknown> | undefined
        // 跳过不存在或不归属当前教师的题目
        if (!q || !isOwnedBy(q as { owner_teacher_id?: number | null }, scope)) continue

        // 原题的 subject/grade 已随上面的 JOIN 一并取出
        const examImport = { subject: q.ei_subject, grade: q.ei_grade } as Record<string, unknown>

        // 难度映射: basic->2, medium->3, hard->4
        const diffMap: Record<string, number> = { basic: 2, medium: 3, hard: 4 }
        const difficultyNum = diffMap[q.difficulty as string] || 3

        // 构建评分标准
        const gradingCriteria = q.question_type === 'choice'
          ? '选择正确答案得分'
          : '答案正确得分，允许合理变体'

        insertStmt.run(
          examImport?.subject || '',
          examImport?.grade || '',
          q.knowledge_point || '',
          q.question_text || '',
          q.standard_answer || '',
          gradingCriteria,
          difficultyNum,
          '[]'
        )

        updateStmt.run(qid)
        savedCount++
      }
    })

    saveMany(question_ids)

    return NextResponse.json({
      message: `成功保存 ${savedCount} 道题到题库`,
      count: savedCount,
    })
  } catch (error: unknown) {
    return apiError(error, '保存到题库错误', '保存失败')
  }
}
