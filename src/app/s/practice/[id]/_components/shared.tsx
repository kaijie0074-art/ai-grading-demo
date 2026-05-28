'use client'

/**
 * 学生端专项练习页共用类型。
 * 原 practice/[id]/page.tsx 单文件 730 行，按主题拆分后此文件收敛公共 interface/type。
 */

export interface PracticeItem {
  question_id: number | null
  knowledge_point: string
  question_text: string
  difficulty: number
  question_type?: string
  options?: string[]
}

export interface AttemptRecord {
  id: number
  item_index: number
  is_correct: number | null
  student_answer: string | null
  ai_explanation: string | null
  created_at: string
}

export interface TaskDetail {
  task: {
    id: number
    title: string
    knowledge_points: string[]
    deadline: string | null
    status: string
    pass_threshold: number
  }
  items: PracticeItem[]
  progress: {
    current_index: number
    correct_count: number
    attempt_count: number
    status: string
    completed_at: string | null
    finaltest_score: number | null
  }
  attempts: AttemptRecord[]
}

export interface SubmitResp {
  is_correct: boolean
  correct_answer: string
  ai_explanation: string
  advance_to: number | null
  finished_practice: boolean
}

export interface ChatMsg { role: 'user' | 'assistant'; content: string }
