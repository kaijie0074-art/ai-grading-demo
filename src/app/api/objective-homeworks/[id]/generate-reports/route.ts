import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import db from '@/lib/db'
import { parseAIJson, parseMarkdownReport, callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { buildObjectiveParentReportPrompt } from '@/lib/prompts'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import { mapLimit } from '@/lib/concurrency'

// POST: 批量生成家长周报
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const homeworkId = params.id
    const body = await req.json().catch(() => ({}))
    const forceRegenerate = body.force_regenerate === true
    const templateId = body.template_id as number | undefined

    // 获取模板
    let templatePrompt = ''
    if (templateId) {
      const tpl = db.prepare('SELECT prompt_text FROM report_templates WHERE id = ?').get(templateId) as { prompt_text: string } | undefined
      if (tpl) templatePrompt = tpl.prompt_text
    } else {
      const tpl = db.prepare('SELECT prompt_text FROM report_templates WHERE is_default = 1').get() as { prompt_text: string } | undefined
      if (tpl) templatePrompt = tpl.prompt_text
    }

    // 获取作业信息（含 owner 校验）
    const hw = db.prepare('SELECT oh.*, c.name as class_name FROM objective_homeworks oh JOIN classes c ON c.id = oh.class_id WHERE oh.id = ?').get(homeworkId) as Record<string, unknown> | undefined
    if (!hw || !isOwnedBy(hw as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '作业不存在' }, { status: 404 })
    }

    // 获取所有已提交的学生
    const submissions = db.prepare(`
      SELECT os.id as submission_id, os.student_name, os.student_id, os.total_score, os.max_score
      FROM objective_submissions os
      WHERE os.homework_id = ?
        AND os.student_id IS NOT NULL
      ORDER BY os.student_name
    `).all(homeworkId) as { submission_id: number; student_name: string; student_id: number; total_score: number; max_score: number }[]

    if (submissions.length === 0) {
      return NextResponse.json({ error: '暂无学生提交' }, { status: 400 })
    }

    // 检查已有周报
    const existingReports = db.prepare(`
      SELECT submission_id, id, status FROM parent_reports WHERE homework_id = ?
    `).all(homeworkId) as { submission_id: number; id: number; status: string }[]

    const existingMap = new Map(existingReports.map(r => [r.submission_id, r]))

    // 筛选需要生成的学生
    const toGenerate = submissions.filter(s => {
      const existing = existingMap.get(s.submission_id)
      if (!existing) return true
      if (forceRegenerate) return true
      return existing.status === 'failed'
    })

    if (toGenerate.length === 0) {
      return NextResponse.json({
        message: '所有学生周报已生成',
        total: submissions.length,
        success: submissions.length,
        failed: 0,
        skipped: submissions.length,
      })
    }

    // 逐个学生生成周报。AI 调用最慢，用并发上限 3 跑（原来 N 个学生串行，30 人必超时）。
    type GenResult = { student_name: string; status: 'success' | 'failed'; report_id?: number; error?: string }
    const generateOne = async (sub: typeof toGenerate[number]): Promise<GenResult> => {
      try {
        // 获取答题详情
        const answers = db.prepare(`
          SELECT oa.*, q.question_text, q.question_type, q.options, q.explanation, q.knowledge_point
          FROM objective_answers oa
          JOIN objective_questions q ON q.id = oa.question_id
          WHERE oa.submission_id = ?
          ORDER BY q.order_index
        `).all(sub.submission_id) as Record<string, unknown>[]

        const correctCount = answers.filter(a => a.is_correct === 1).length
        const wrongCount = answers.length - correctCount

        // 薄弱知识点
        const weakPointsArr = answers
          .filter(a => a.is_correct === 0 && a.knowledge_point)
          .map(a => a.knowledge_point as string)
        const weakPoints = Array.from(new Set(weakPointsArr)).join('、')

        // 错题解析
        const wrongAnalyses: string[] = []
        for (const a of answers.filter(a => a.is_correct === 0)) {
          const analysis = db.prepare('SELECT * FROM wrong_question_analyses WHERE answer_id = ?').get(a.id as number) as Record<string, unknown> | undefined
          if (analysis) {
            wrongAnalyses.push(`题目: ${a.question_text}\n考点: ${analysis.test_point}\n错因: ${analysis.mistake_reason}\n建议: ${analysis.study_suggestion}`)
          } else {
            wrongAnalyses.push(`题目: ${a.question_text}\n标准答案: ${a.standard_answer}\n学生答案: ${a.student_answer}`)
          }
        }

        // 同类练习完成情况
        const practiceInfo: string[] = []
        for (const a of answers.filter(a => a.is_correct === 0)) {
          const attempt = db.prepare('SELECT * FROM practice_attempts WHERE answer_id = ?').get(a.id as number) as Record<string, unknown> | undefined
          if (attempt) {
            practiceInfo.push(`针对"${(a.knowledge_point as string) || '未知知识点'}"的练习: 完成${attempt.correct_count}/${attempt.total_count}题`)
          }
        }

        // 构建 prompt
        const templatePrefix = templatePrompt ? `# 模板要求\n${templatePrompt}\n\n` : ''
        const prompt = templatePrefix + buildObjectiveParentReportPrompt({
          studentName: sub.student_name,
          homeworkTitle: hw.title as string,
          className: hw.class_name as string,
          totalScore: sub.total_score,
          maxScore: sub.max_score,
          correctCount,
          wrongCount,
          totalCount: answers.length,
          weakPoints,
          wrongAnalyses: wrongAnalyses.join('\n\n'),
          practiceInfo: practiceInfo.join('\n'),
        })

        // 调用 AI
        const aiResponse = await callAIText({
          prompt,
          system: '你是一位专业的教培机构老师，擅长撰写家长周报。请严格按照要求的 JSON 格式输出。',
          maxTokens: 3000,
          temperature: 0.3,
          json: true,
        })

        // 解析 JSON。如果 AI 不听话返回纯 markdown，走 parseMarkdownReport 兜底
        // 把整段切成 summary/progress/problems/actions/parentSuggestion 五段，保证家长端不空白。
        let parsed: Record<string, unknown>
        try {
          parsed = parseAIJson(aiResponse)
        } catch {
          const jsonMatch = aiResponse.match(/\{[\s\S]*\}/)
          if (jsonMatch) {
            try {
              parsed = parseAIJson(jsonMatch[0])
            } catch {
              parsed = { ...parseMarkdownReport(aiResponse), _fallbackFromMarkdown: true }
            }
          } else {
            parsed = { ...parseMarkdownReport(aiResponse), _fallbackFromMarkdown: true }
          }
        }

        // P6-D：若 AI 返回 JSON 但 summary/progress 都空（旧 prompt 阶段的脏数据），
        // 再走一次 markdown 切片，把 problems/actions 里的整段还原成各小节
        const hasContentFields = Boolean(
          (parsed.summary as string) || (parsed.progress as string) || (parsed.parentSuggestion as string)
        )
        if (!hasContentFields && (parsed.fullText || parsed.problems || parsed.actions)) {
          const mergedRaw = [parsed.fullText, parsed.problems, parsed.actions].filter(Boolean).join('\n\n') as string
          const remapped = parseMarkdownReport(mergedRaw)
          parsed = { ...remapped, weakPoints: parsed.weakPoints, fullText: parsed.fullText || mergedRaw, _fallbackFromMarkdown: true }
        }

        // weakPoints 兜底：若 AI 没返回数组，从 weakPoints 入参字符串切
        if (!Array.isArray(parsed.weakPoints)) {
          const wp = weakPoints.split(/[、,，]/).map(s => s.trim()).filter(Boolean)
          parsed.weakPoints = wp
        }

        // P6-D：把基础统计数据塞进 sourceData，家长端可以直接渲染 3 个大数字
        const correctRate = answers.length > 0 ? Math.round((correctCount / answers.length) * 100) : 0
        parsed.avgScore = Math.round(sub.total_score * 10) / 10
        parsed.correctRate = correctRate
        parsed.totalWrong = wrongCount

        const fullText = (parsed.fullText as string) || [
          parsed.summary ? `一、本周总评\n${parsed.summary}` : '',
          parsed.progress ? `二、本周亮点\n${parsed.progress}` : '',
          parsed.problems ? `三、待提升\n${parsed.problems}` : '',
          parsed.actions ? `四、错题与针对练习建议\n${parsed.actions}` : '',
          parsed.parentSuggestion ? `五、家长配合建议\n${parsed.parentSuggestion}` : '',
        ].filter(Boolean).join('\n\n')

        // 保存或更新
        const existing = existingMap.get(sub.submission_id)
        let reportId: number
        if (existing && forceRegenerate) {
          db.prepare(`
            UPDATE parent_reports SET
              ai_draft = ?, final_content = ?, source_data_json = ?,
              status = 'draft', error_message = '',
              updated_at = datetime('now', 'localtime')
            WHERE id = ?
          `).run(fullText, fullText, JSON.stringify(parsed), existing.id)
          reportId = existing.id
        } else {
          const result = db.prepare(`
            INSERT INTO parent_reports (student_name, student_id, record_ids, period, ai_draft, final_content, status, homework_id, submission_id, source_data_json, share_token, owner_teacher_id)
            VALUES (?, ?, '[]', ?, ?, ?, 'draft', ?, ?, ?, ?, ?)
          `).run(
            sub.student_name,
            sub.student_id,
            hw.title as string,
            fullText,
            fullText,
            homeworkId,
            sub.submission_id,
            JSON.stringify(parsed),
            crypto.randomBytes(16).toString('hex'),
            scope.teacherId
          )
          reportId = Number(result.lastInsertRowid)
        }
        return { student_name: sub.student_name, status: 'success', report_id: reportId }
      } catch (err: unknown) {
        const errorMsg = friendlyAIError(err)
        // 保存失败记录
        const existing = existingMap.get(sub.submission_id)
        if (existing) {
          db.prepare(`UPDATE parent_reports SET status = 'failed', error_message = ?, updated_at = datetime('now', 'localtime') WHERE id = ?`).run(errorMsg, existing.id)
        } else {
          db.prepare(`
            INSERT INTO parent_reports (student_name, student_id, record_ids, period, ai_draft, final_content, status, homework_id, submission_id, error_message, share_token, owner_teacher_id)
            VALUES (?, ?, '[]', ?, '', '', 'failed', ?, ?, ?, ?, ?)
          `).run(sub.student_name, sub.student_id, hw.title as string, homeworkId, sub.submission_id, errorMsg, crypto.randomBytes(16).toString('hex'), scope.teacherId)
        }
        return { student_name: sub.student_name, status: 'failed', error: errorMsg }
      }
    }

    const results = await mapLimit(toGenerate, 3, generateOne)
    const successCount = results.filter(r => r.status === 'success').length
    const failCount = results.filter(r => r.status === 'failed').length

    return NextResponse.json({
      message: `生成完成：成功 ${successCount}，失败 ${failCount}`,
      total: submissions.length,
      success: successCount,
      failed: failCount,
      skipped: submissions.length - toGenerate.length,
      results,
    })
  } catch (error: unknown) {
    logger.error('批量生成周报错误:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}

// GET: 获取某作业的所有周报
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const homeworkId = params.id

    // 校验作业 owner
    const hw = db.prepare('SELECT owner_teacher_id FROM objective_homeworks WHERE id = ?').get(homeworkId) as { owner_teacher_id?: number | null } | undefined
    if (!hw || !isOwnedBy(hw, scope)) {
      return NextResponse.json({ error: '作业不存在' }, { status: 404 })
    }

    const reports = db.prepare(`
      SELECT pr.*, os.total_score, os.max_score
      FROM parent_reports pr
      LEFT JOIN objective_submissions os ON os.id = pr.submission_id
      WHERE pr.homework_id = ?
      ORDER BY pr.student_name
    `).all(homeworkId) as Record<string, unknown>[]

    // 获取每个学生的答题统计
    const enriched = reports.map(r => {
      const submissionId = r.submission_id as number
      let correctCount = 0
      let wrongCount = 0
      let weakPoints: string[] = []

      if (submissionId) {
        const answers = db.prepare(`
          SELECT is_correct, knowledge_point FROM objective_answers WHERE submission_id = ?
        `).all(submissionId) as { is_correct: number; knowledge_point: string }[]
        correctCount = answers.filter(a => a.is_correct === 1).length
        wrongCount = answers.length - correctCount
        weakPoints = Array.from(new Set(answers.filter(a => a.is_correct === 0 && a.knowledge_point).map(a => a.knowledge_point)))
      }

      // 检查同类练习
      let practiceCompleted = 0
      if (submissionId) {
        const practice = db.prepare(`
          SELECT COUNT(*) as c FROM practice_attempts pa
          JOIN objective_answers oa ON oa.id = pa.answer_id
          WHERE oa.submission_id = ?
        `).get(submissionId) as { c: number }
        practiceCompleted = practice.c
      }

      // P6-C: 联表查家长邮箱（按 student_name 取最新一条），用于批量页"发送"按钮启用判断
      const student = db.prepare('SELECT parent_email FROM students WHERE name = ? ORDER BY id DESC LIMIT 1').get(r.student_name as string) as
        | { parent_email: string | null }
        | undefined

      return {
        ...r,
        source_data_json: r.source_data_json ? JSON.parse(r.source_data_json as string) : null,
        correct_count: correctCount,
        wrong_count: wrongCount,
        weak_points: weakPoints,
        practice_completed: practiceCompleted,
        parent_email: student?.parent_email || null,
      }
    })

    return NextResponse.json(enriched)
  } catch (error: unknown) {
    return apiError(error, '获取周报列表错误', '获取失败')
  }
}
