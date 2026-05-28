/**
 * 专项练习任务相关类型 + 选题逻辑
 */

export interface PracticeTaskItem {
  /** 题库 id（如果是 AI 生成的题为 null） */
  question_id: number | null
  knowledge_point: string
  question_text: string
  standard_answer: string
  difficulty: number
  /** 题型快照：'choice' | 'blank' | 'judge' | ...，用来前端判分时选择比对方式 */
  question_type?: string
  /** 选择题选项快照（题库有就带上） */
  options?: string[]
}

export interface PracticeTaskRow {
  id: number
  title: string
  class_id: number | null
  class_name: string
  source_type: string
  source_id: number | null
  knowledge_points: string[]
  items: PracticeTaskItem[]
  finaltest_items?: PracticeTaskItem[]
  deadline: string | null
  pass_threshold: number
  status: string
  owner_teacher_id: number | null
  created_at: string
  updated_at: string
}

/** 从题库 questions 表选题：按 KP 抽 N 道，随机打乱顺序 */
export interface QuestionRow {
  id: number
  subject: string
  grade: string
  knowledge_point: string
  question_text: string
  standard_answer: string
  difficulty: number
  archived: number
}

export function pickItems(
  questions: QuestionRow[],
  knowledgePoints: string[],
  perKp: number,
): PracticeTaskItem[] {
  const items: PracticeTaskItem[] = []
  for (const kp of knowledgePoints) {
    const candidates = questions.filter(q => q.knowledge_point === kp && q.archived === 0)
    // 简单乱序
    const shuffled = [...candidates].sort(() => Math.random() - 0.5)
    for (const q of shuffled.slice(0, perKp)) {
      items.push({
        question_id: q.id,
        knowledge_point: q.knowledge_point,
        question_text: q.question_text,
        standard_answer: q.standard_answer,
        difficulty: q.difficulty,
      })
    }
  }
  return items
}

/**
 * 选终测题：同 KP，但排除练习题里已经出现过的 question_id
 * 默认每个 KP 抽 perKp 道（默认 1），上限 maxItems。
 */
export function pickFinaltestItems(
  questions: QuestionRow[],
  knowledgePoints: string[],
  excludeIds: Set<number>,
  perKp: number = 1,
  maxItems: number = 5,
): PracticeTaskItem[] {
  const out: PracticeTaskItem[] = []
  for (const kp of knowledgePoints) {
    if (out.length >= maxItems) break
    const candidates = questions.filter(q =>
      q.knowledge_point === kp && q.archived === 0 && !excludeIds.has(q.id)
    )
    const shuffled = [...candidates].sort(() => Math.random() - 0.5)
    for (const q of shuffled.slice(0, perKp)) {
      if (out.length >= maxItems) break
      out.push({
        question_id: q.id,
        knowledge_point: q.knowledge_point,
        question_text: q.question_text,
        standard_answer: q.standard_answer,
        difficulty: q.difficulty,
      })
    }
  }
  return out
}
