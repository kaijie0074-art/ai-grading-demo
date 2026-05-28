/**
 * 备课记录类型 + 帮手函数
 */

/** AI 基于本题生成的同类题（重点题专属，按需生成、幂等存储到 item.similar_questions） */
export interface SimilarQuestion {
  question_text: string
  question_type: 'choice' | 'blank' | 'judge'
  /** 选择题专属，其他类型为空数组 */
  options: string[]
  standard_answer: string
  /** AI 给出的解析（可选） */
  explanation?: string
  /** 难度 1-5，跟随原题 */
  difficulty: number
}

export interface LessonPrepItem {
  question_text: string
  knowledge_point: string
  standard_answer: string
  difficulty: number
  teaching_focus: string
  common_mistakes: string[]
  suggested_approach: string
  /** 教师在详情页勾选的"重点讲解题" */
  is_key?: boolean
  /** AI 深度解析（按需生成，幂等存储） */
  deep_analysis?: string
  /** AI 同类题（重点题专属，按需生成） */
  similar_questions?: SimilarQuestion[]
}

export interface LessonPrepRow {
  id: number
  paper_name: string
  subject: string
  grade: string
  material_type: string
  lesson_summary: string
  items: LessonPrepItem[]
  /** 教师可选上传的答案 / 解析文档抽出的标准答案，key=题号字符串 */
  answer_key?: Record<string, string> | null
  teacher_notes: string
  class_id: number | null
  class_name: string
  owner_teacher_id: number | null
  created_at: string
  updated_at: string
}

/** sanitize item before save: ensure shape matches schema */
export function sanitizeItem(raw: unknown): LessonPrepItem | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const question_text = typeof o.question_text === 'string' ? o.question_text : ''
  if (!question_text.trim()) return null
  return {
    question_text,
    knowledge_point: typeof o.knowledge_point === 'string' ? o.knowledge_point : '',
    standard_answer: typeof o.standard_answer === 'string' ? o.standard_answer : '',
    difficulty: typeof o.difficulty === 'number' ? o.difficulty : 3,
    teaching_focus: typeof o.teaching_focus === 'string' ? o.teaching_focus : '',
    common_mistakes: Array.isArray(o.common_mistakes)
      ? o.common_mistakes.filter((x): x is string => typeof x === 'string')
      : [],
    suggested_approach: typeof o.suggested_approach === 'string' ? o.suggested_approach : '',
    is_key: !!o.is_key,
    deep_analysis: typeof o.deep_analysis === 'string' ? o.deep_analysis : undefined,
    similar_questions: Array.isArray(o.similar_questions)
      ? (o.similar_questions as unknown[])
          .map(sanitizeSimilarQuestion)
          .filter((q): q is SimilarQuestion => q !== null)
      : undefined,
  }
}

function sanitizeSimilarQuestion(raw: unknown): SimilarQuestion | null {
  if (!raw || typeof raw !== 'object') return null
  const o = raw as Record<string, unknown>
  const question_text = typeof o.question_text === 'string' ? o.question_text.trim() : ''
  if (!question_text) return null
  const qt = o.question_type
  const question_type: SimilarQuestion['question_type'] =
    qt === 'choice' || qt === 'blank' || qt === 'judge' ? qt : 'blank'
  return {
    question_text,
    question_type,
    options: Array.isArray(o.options)
      ? (o.options as unknown[]).filter((x): x is string => typeof x === 'string')
      : [],
    standard_answer: typeof o.standard_answer === 'string' ? o.standard_answer : '',
    explanation: typeof o.explanation === 'string' ? o.explanation : undefined,
    difficulty: typeof o.difficulty === 'number' ? o.difficulty : 3,
  }
}
