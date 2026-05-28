import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { callAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { buildSimilarQuestionPrompt } from '@/lib/prompts'
import { logger } from '@/lib/logger'

// POST: 为选中的导入题生成同类题
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const examImportId = parseInt(params.id)
    if (isNaN(examImportId)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const examImport = db.prepare('SELECT * FROM exam_imports WHERE id = ?').get(examImportId) as { owner_teacher_id?: number | null } | undefined
    if (!examImport || !isOwnedBy(examImport, scope)) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 })
    }

    const body = await request.json()
    const { question_ids, count_per_question = 3, target_type = 'same', difficulty = 'same' } = body

    if (!question_ids || !Array.isArray(question_ids) || question_ids.length === 0) {
      return NextResponse.json({ error: '请至少选择一道题目' }, { status: 400 })
    }

    // 更新状态为 generating
    db.prepare("UPDATE exam_imports SET status = 'generating', updated_at = datetime('now','localtime') WHERE id = ?")
      .run(examImportId)

    // 删除之前为这些题目生成的同类题
    for (const qid of question_ids) {
      db.prepare('DELETE FROM generated_similar_questions WHERE source_imported_question_id = ? AND exam_import_id = ?')
        .run(qid, examImportId)
    }

    let totalGenerated = 0

    const insertStmt = db.prepare(`
      INSERT INTO generated_similar_questions
      (source_imported_question_id, exam_import_id, question_type, question_text, options, standard_answer, acceptable_answers, explanation, knowledge_point, difficulty, similarity_note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (const questionId of question_ids) {
      const question = db.prepare('SELECT * FROM imported_questions WHERE id = ?').get(questionId) as Record<string, unknown> | undefined
      if (!question) continue

      const prompt = buildSimilarQuestionPrompt(
        {
          questionType: question.question_type as string,
          questionText: question.question_text as string,
          options: question.options as string,
          standardAnswer: question.standard_answer as string,
          explanation: question.explanation as string,
          knowledgePoint: question.knowledge_point as string,
          difficulty: question.difficulty as string,
        },
        count_per_question,
        target_type,
        difficulty
      )

      try {
        const result = await callAIJson<{ questions: Record<string, unknown>[] }>({
          prompt,
          system: '你是一位专业的教培机构老师，擅长生成同类练习题。请严格按照要求的 JSON 格式输出。',
          maxTokens: 6000,
          temperature: 0.7,
        })

        const questions = result?.questions || []
        for (const q of questions) {
          const options = q.options || {}
          const optionsStr = typeof options === 'string' ? options : JSON.stringify(options)
          insertStmt.run(
            questionId,
            examImportId,
            q.questionType || 'choice',
            q.questionText || '',
            optionsStr,
            q.standardAnswer || '',
            q.acceptableAnswers || '',
            q.explanation || '',
            q.knowledgePoint || question.knowledge_point || '',
            q.difficulty || 'medium',
            q.similarityNote || ''
          )
          totalGenerated++
        }
      } catch (aiErr) {
        logger.error(`生成同类题失败 (question_id=${questionId}):`, aiErr)
        // 继续处理其他题目
      }
    }

    // 更新状态为 completed
    db.prepare("UPDATE exam_imports SET status = 'completed', error_message = '', updated_at = datetime('now','localtime') WHERE id = ?")
      .run(examImportId)

    return NextResponse.json({
      message: `成功生成 ${totalGenerated} 道同类题`,
      count: totalGenerated,
    })
  } catch (error: unknown) {
    logger.error('生成同类题错误:', error)
    const friendly = friendlyAIError(error)
    try {
      const id = parseInt(params.id)
      if (!isNaN(id)) {
        db.prepare("UPDATE exam_imports SET status = 'parse_failed', error_message = ?, updated_at = datetime('now','localtime') WHERE id = ?")
          .run(friendly, id)
      }
    } catch { /* ignore */ }
    return NextResponse.json({ error: friendly }, { status: 500 })
  }
}
