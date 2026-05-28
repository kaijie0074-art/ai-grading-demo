'use client'

/**
 * 学生端做作业页各阶段共用的基座：类型定义、常量、小工具。
 * 原 s/homework/[id]/page.tsx 单文件 1106 行，按四阶段流程拆分后此文件收敛公共部分。
 */

// ── 错题 AI 多轮答疑（Feature ②）的单条消息 ───────────────────
export interface ChatMessage {
  id: number
  role: string
  content: string
  created_at?: string
}

export interface Question {
  id: number
  question_type: string
  question_text: string
  options: string
  standard_answer: string
  acceptable_answers: string
  knowledge_point: string
  explanation: string
  score: number
  order_index: number
}

export interface HomeworkData {
  id: number
  title: string
  subject: string
  description: string
  status: string
  deadline: string | null
  class_name: string
  questions: Question[]
}

export interface WrongAnalysis {
  test_point: string
  correct_thinking: string
  mistake_reason: string
  problem_reflected: string
  study_suggestion: string
  student_message: string
}

export interface SubmitResult {
  submission_id: number
  total_score: number
  max_score: number
  details: {
    question_id: number
    student_answer: string
    is_correct: boolean
    score: number
    standard_answer: string
    knowledge_point: string
  }[]
  answer_id_map: Record<number, number>
  analyses: Record<number, WrongAnalysis>
}

export interface PracticeQuestion {
  id: number
  question_type: string
  question_text: string
  options: string
  standard_answer: string
  acceptable_answers: string
  explanation: string
  knowledge_point: string
  difficulty: number
  order_index: number
}

/** 同类练习的提交结果。 */
export interface PracticeResult {
  correct_count: number
  total_count: number
  details: {
    question_id: number
    student_answer: string
    is_correct: boolean
    standard_answer: string
    explanation: string
  }[]
}

/** 做作业页流程：开始 → 答题 → 确认 → AI 批改中 → 结果。 */
export type Phase = 'start' | 'answer' | 'confirm' | 'grading' | 'result'

/** 解析题目选项 JSON 串，失败返回空数组。 */
export const parsedOptions = (optStr: string): string[] => {
  try { return JSON.parse(optStr) } catch { return [] }
}

/** 同类练习掌握度文案 / 配色。 */
export const getMasteryMessage = (correct: number, total: number) => {
  if (correct === total) return { text: '初步掌握', color: 'text-success', bg: 'bg-success-soft' }
  if (correct > 0) return { text: '还需要继续巩固', color: 'text-warning', bg: 'bg-warning-soft' }
  return { text: '建议回看原题解析', color: 'text-danger', bg: 'bg-danger-soft' }
}
