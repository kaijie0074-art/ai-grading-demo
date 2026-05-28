import { NextRequest, NextResponse } from 'next/server'
import crypto from 'crypto'
import db from '@/lib/db'
import { parseAIJson, parseMarkdownReport, callAIText } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { buildWeeklyReportPrompt } from '@/lib/prompts'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { logger } from '@/lib/logger'
import { mapLimit } from '@/lib/concurrency'

// POST: 生成周期周报
// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { class_id, start_date, end_date, student_name, template_id } = body as {
      class_id: number
      start_date: string
      end_date: string
      student_name?: string
      template_id?: number
    }

    if (!class_id || !start_date || !end_date) {
      return NextResponse.json({ error: '缺少必要参数' }, { status: 400 })
    }

    // 获取模板
    let templatePrompt = ''
    if (template_id) {
      const tpl = db.prepare('SELECT prompt_text FROM report_templates WHERE id = ?').get(template_id) as { prompt_text: string } | undefined
      if (tpl) templatePrompt = tpl.prompt_text
    } else {
      const tpl = db.prepare('SELECT prompt_text FROM report_templates WHERE is_default = 1').get() as { prompt_text: string } | undefined
      if (tpl) templatePrompt = tpl.prompt_text
    }

    // 获取班级信息（含 owner 校验）
    const cls = db.prepare('SELECT * FROM classes WHERE id = ?').get(class_id) as Record<string, unknown> | undefined
    if (!cls || !isOwnedBy(cls as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '班级不存在' }, { status: 404 })
    }

    // 获取该班级在时间范围内的作业
    const homeworks = db.prepare(`
      SELECT oh.id, oh.title FROM objective_homeworks oh
      WHERE oh.class_id = ? AND oh.created_at >= ? AND oh.created_at <= ?
    `).all(class_id, start_date, end_date + ' 23:59:59') as { id: number; title: string }[]

    if (homeworks.length === 0) {
      return NextResponse.json({ error: '该时间段内没有作业' }, { status: 400 })
    }

    const hwIds = homeworks.map(h => h.id)
    const placeholders = hwIds.map(() => '?').join(',')

    // 获取学生列表（非 admin 时仅取归属当前 teacher 的学生）
    let studentNames: string[]
    if (student_name) {
      studentNames = [student_name]
    } else {
      let stuQuery = `
        SELECT DISTINCT os.student_name FROM objective_submissions os
        WHERE os.homework_id IN (${placeholders})
      `
      const stuParams: unknown[] = [...hwIds]
      if (!scope.isAdmin) {
        // 通过 students 表过滤：当前 teacher 拥有的学生姓名才纳入
        stuQuery += ` AND os.student_name IN (SELECT name FROM students WHERE owner_teacher_id = ?)`
        stuParams.push(scope.teacherId)
      }
      stuQuery += ' ORDER BY os.student_name'
      const students = db.prepare(stuQuery).all(...stuParams) as { student_name: string }[]
      studentNames = students.map(s => s.student_name)
    }

    // 逐个学生生成周报，AI 调用用并发上限 3（原来串行，整班必超时）
    type GenResult = { student_name: string; status: 'success' | 'failed' | 'skipped'; report_id?: number; error?: string }
    const generateOne = async (name: string): Promise<GenResult> => {
      try {
        // X5: 先定位 student_id —— 周报必须带 student_id，否则家长端 (按 student_id 过滤) 不可见
        // 周报上下文有 class_id + name + owner_teacher_id，直接反查 students
        const stu = db.prepare(
          `SELECT id FROM students WHERE name = ? AND class_id = ? AND owner_teacher_id = ?`
        ).get(name, class_id, scope.teacherId) as { id: number } | undefined
        if (!stu) {
          logger.warn('生成周报：student_id 缺失，跳过', { student_name: name, class_id, teacher_id: scope.teacherId })
          return { student_name: name, status: 'skipped', error: '未在该班级找到此学生（请检查学生管理）' }
        }
        const studentId = stu.id

        // 汇总数据
        const submissions = db.prepare(`
          SELECT os.id, os.total_score, os.max_score FROM objective_submissions os
          WHERE os.homework_id IN (${placeholders}) AND os.student_name = ?
        `).all(...hwIds, name) as { id: number; total_score: number; max_score: number }[]

        const submissionCount = submissions.length
        if (submissionCount === 0) {
          return { student_name: name, status: 'skipped', error: '未提交作业' }
        }

        const subIds = submissions.map(s => s.id)
        const subPlaceholders = subIds.map(() => '?').join(',')

        const answers = db.prepare(`
          SELECT oa.is_correct, oa.score, oa.knowledge_point FROM objective_answers oa
          WHERE oa.submission_id IN (${subPlaceholders})
        `).all(...subIds) as { is_correct: number; score: number; knowledge_point: string }[]

        const totalScore = submissions.reduce((s, sub) => s + sub.total_score, 0)
        const maxScore = submissions.reduce((s, sub) => s + sub.max_score, 0)
        const correctCount = answers.filter(a => a.is_correct === 1).length
        const wrongCount = answers.filter(a => a.is_correct === 0).length
        const avgScore = maxScore > 0 ? (totalScore / submissions.length).toFixed(1) : '0'
        const correctRate = answers.length > 0 ? ((correctCount / answers.length) * 100).toFixed(1) + '%' : '0%'

        // 薄弱知识点
        const weakMap = new Map<string, number>()
        answers.filter(a => a.is_correct === 0 && a.knowledge_point).forEach(a => {
          weakMap.set(a.knowledge_point, (weakMap.get(a.knowledge_point) || 0) + 1)
        })
        const weakPoints = Array.from(weakMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([k, v]) => `${k}(${v}次)`)
          .join('、')

        // 同类练习
        const practice = db.prepare(`
          SELECT pa.correct_count, pa.total_count FROM practice_attempts pa
          JOIN objective_answers oa ON oa.id = pa.answer_id
          WHERE oa.submission_id IN (${subPlaceholders})
        `).all(...subIds) as { correct_count: number; total_count: number }[]

        const practiceCount = practice.length
        const practiceCorrect = practice.reduce((s, p) => s + p.correct_count, 0)
        const practiceTotal = practice.reduce((s, p) => s + p.total_count, 0)
        const practiceCorrectRate = practiceTotal > 0 ? ((practiceCorrect / practiceTotal) * 100).toFixed(1) + '%' : '无数据'

        // 未完成练习（有错题但没有练习记录）
        const wrongAnswerIds = db.prepare(`
          SELECT oa.id FROM objective_answers oa
          WHERE oa.submission_id IN (${subPlaceholders}) AND oa.is_correct = 0
        `).all(...subIds) as { id: number }[]

        const practicedAnswerIds = db.prepare(`
          SELECT pa.answer_id FROM practice_attempts pa
          JOIN objective_answers oa ON oa.id = pa.answer_id
          WHERE oa.submission_id IN (${subPlaceholders})
        `).all(...subIds) as { answer_id: number }[]
        const practicedSet = new Set(practicedAnswerIds.map(p => p.answer_id))
        const incompletePractice = wrongAnswerIds.filter(a => !practicedSet.has(a.id)).length

        // 调用 AI
        const templatePrefix = templatePrompt ? `# 模板要求\n${templatePrompt}\n\n` : ''
        const prompt = templatePrefix + buildWeeklyReportPrompt({
          studentName: name,
          className: cls.name as string,
          startDate: start_date,
          endDate: end_date,
          homeworkCount: homeworks.length,
          submissionCount,
          avgScore,
          correctRate,
          wrongCount,
          weakPoints,
          practiceCount,
          practiceCorrectRate,
          incompletePractice,
        })

        const aiResponse = await callAIText({
          prompt,
          system: '你是一位专业的教培机构老师，擅长撰写家长周报。请严格按照要求的 JSON 格式输出。',
          maxTokens: 3000,
          temperature: 0.3,
          json: true,
        })

        // P6-D: 解析 JSON，失败/缺字段时走 markdown 兜底，保证家长端不空白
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

        const hasContentFields = Boolean(
          (parsed.summary as string) || (parsed.progress as string) || (parsed.parentSuggestion as string)
        )
        if (!hasContentFields && (parsed.fullText || parsed.problems || parsed.actions)) {
          const mergedRaw = [parsed.fullText, parsed.problems, parsed.actions].filter(Boolean).join('\n\n') as string
          const remapped = parseMarkdownReport(mergedRaw)
          parsed = {
            ...remapped,
            nextWeek: parsed.nextWeek,
            weakPoints: parsed.weakPoints,
            fullText: parsed.fullText || mergedRaw,
            _fallbackFromMarkdown: true,
          }
        }

        if (!Array.isArray(parsed.weakPoints)) {
          const wp = (weakPoints || '').split(/[、,，]/).map(s => s.replace(/\(\d+次\)/, '').trim()).filter(Boolean)
          parsed.weakPoints = wp
        }

        const fullText = (parsed.fullText as string) || [
          parsed.summary ? `一、本周总评\n${parsed.summary}` : '',
          parsed.progress ? `二、本周亮点\n${parsed.progress}` : '',
          parsed.problems ? `三、待提升\n${parsed.problems}` : '',
          parsed.actions ? `四、针对性训练\n${parsed.actions}` : '',
          parsed.nextWeek ? `五、下周建议\n${parsed.nextWeek}` : '',
          parsed.parentSuggestion ? `六、家长配合\n${parsed.parentSuggestion}` : '',
        ].filter(Boolean).join('\n\n')

        // 保存
        // X5: 带上 student_id，保证家长端按 student_id 过滤后可见
        const result = db.prepare(`
          INSERT INTO parent_reports (student_name, student_id, record_ids, period, ai_draft, final_content, status, homework_id, source_data_json, report_type, share_token, owner_teacher_id)
          VALUES (?, ?, '[]', ?, ?, ?, 'draft', NULL, ?, 'weekly_report', ?, ?)
        `).run(
          name,
          studentId,
          `${start_date} ~ ${end_date}`,
          fullText,
          fullText,
          JSON.stringify(parsed),
          crypto.randomBytes(16).toString('hex'),
          scope.teacherId
        )

        return { student_name: name, status: 'success', report_id: Number(result.lastInsertRowid) }
      } catch (err: unknown) {
        const errorMsg = friendlyAIError(err)
        return { student_name: name, status: 'failed', error: errorMsg }
      }
    }

    const results = await mapLimit(studentNames, 3, generateOne)
    const successCount = results.filter(r => r.status === 'success').length
    const failedCount = results.filter(r => r.status === 'failed').length

    return NextResponse.json({
      message: `生成完成：成功 ${successCount}，失败 ${failedCount}`,
      results,
    })
  } catch (error: unknown) {
    logger.error('生成周期周报错误:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}
