import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { getStudentSession } from '@/lib/student-session'
import { apiError } from '@/lib/api-error'

/**
 * GET /api/student/teacher-key-questions
 *
 * 返回该学生所在班级所有备课材料里"老师标记的重点题"。
 * 教师在 lesson-prep 详情页点 ⭐ 标记的 is_key=true 的题，会出现在学生这里。
 *
 * 数据源：lesson_preps WHERE class_id = student.class_id，扁平展开 items[is_key=true]
 *
 * 不需要学生做——只读列表，学生看到答案 + 解析 + 同类题数量，作为复习重点参考。
 */

interface LessonItem {
  question_text: string
  knowledge_point?: string
  standard_answer?: string
  difficulty?: number
  is_key?: boolean
  teaching_focus?: string
  common_mistakes?: string[]
  suggested_approach?: string
  deep_analysis?: string
  similar_questions?: Array<{ question_text: string; options: string[]; standard_answer: string; explanation?: string; question_type?: string }>
}

interface KeyQuestionRow {
  lesson_prep_id: number
  lesson_prep_title: string
  paper_subject: string
  paper_updated_at: string
  item_index: number
  question_text: string
  standard_answer: string
  knowledge_point: string
  difficulty: number
  teaching_focus: string
  common_mistakes: string[]
  suggested_approach: string
  has_deep_analysis: boolean
  deep_analysis: string
  similar_count: number
  similar_questions: LessonItem['similar_questions']
}

export async function GET(req: NextRequest) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })
    if (session.class_id == null) {
      return NextResponse.json({ total: 0, questions: [], message: '账号未绑定班级' })
    }

    // 查该班级所有备课（按更新时间倒序）
    const lessonPreps = db.prepare(`
      SELECT id, paper_name, subject, items_json, updated_at
      FROM lesson_preps
      WHERE class_id = ?
      ORDER BY updated_at DESC
    `).all(session.class_id) as Array<{ id: number; paper_name: string; subject: string; items_json: string; updated_at: string }>

    const allKey: KeyQuestionRow[] = []
    for (const lp of lessonPreps) {
      let items: LessonItem[] = []
      try { items = JSON.parse(lp.items_json) } catch { continue }
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        if (!it?.is_key || !it.question_text) continue
        allKey.push({
          lesson_prep_id: lp.id,
          lesson_prep_title: lp.paper_name || '（未命名备课）',
          paper_subject: lp.subject || '',
          paper_updated_at: lp.updated_at,
          item_index: i,
          question_text: it.question_text,
          standard_answer: it.standard_answer || '',
          knowledge_point: it.knowledge_point || '',
          difficulty: it.difficulty || 3,
          teaching_focus: it.teaching_focus || '',
          common_mistakes: Array.isArray(it.common_mistakes) ? it.common_mistakes : [],
          suggested_approach: it.suggested_approach || '',
          has_deep_analysis: !!it.deep_analysis,
          deep_analysis: it.deep_analysis || '',
          similar_count: Array.isArray(it.similar_questions) ? it.similar_questions.length : 0,
          similar_questions: Array.isArray(it.similar_questions) ? it.similar_questions : [],
        })
      }
    }

    return NextResponse.json({
      total: allKey.length,
      questions: allKey,
      student: { id: session.student_id, name: session.student_name, class_id: session.class_id },
    })
  } catch (error) {
    return apiError(error, '获取老师重点题失败', '加载失败')
  }
}
