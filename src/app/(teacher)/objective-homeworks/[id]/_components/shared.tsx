'use client'

/**
 * 客观题作业详情页各区块共用的基座：数据类型定义与小工具。
 * 原 [id]/page.tsx 单文件 837 行，按主题拆分后此文件收敛公共类型与 helper。
 */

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

export interface AnswerDetail {
  id: number
  question_id: number
  question_text: string
  question_type: string
  options: string
  explanation: string
  student_answer: string
  is_correct: number
  score: number
  standard_answer: string
  knowledge_point: string
  teacher_is_correct: number | null
  teacher_score: number | null
  teacher_note: string
  review_status: string
}

export interface ReviewPackage {
  id: number
  answer_id: number
  correction_task: string
  same_type_questions: string
  variant_questions: string
  retest_question: string
  teacher_usage_note: string
  created_at: string
}

export interface StudentSubmission {
  id: number
  student_name: string
  total_score: number
  max_score: number
  submitted_at: string
  correct_count: number
  total_count: number
  details: AnswerDetail[]
}

export interface PerQuestionStat {
  id: number
  question_text: string
  question_type: string
  knowledge_point: string
  standard_answer: string
  score: number
  order_index: number
  total: number
  correct_count: number
  wrong_count: number
  accuracy: number
}

export interface WrongQuestion {
  id: number
  question_text: string
  question_type: string
  knowledge_point: string
  standard_answer: string
  order_index: number
  total: number
  wrong_count: number
  wrong_rate: number
}

export interface WeakPoint {
  knowledge_point: string
  total: number
  wrong_count: number
  wrong_rate: number
  student_count: number
  question_count: number
}

export interface Summary {
  submitted_count: number
  avg_score: number
  max_score: number
  min_score: number
  avg_accuracy: number
}

export interface HomeworkDetail {
  id: number
  title: string
  class_name: string
  subject: string
  description: string
  status: string
  created_at: string
  deadline: string | null
  published_at: string | null
  questions: Question[]
  submissions: StudentSubmission[]
}

export interface ResultsData {
  summary: Summary
  students: StudentSubmission[]
  unsubmittedStudents: { name: string }[]
  perQuestion: PerQuestionStat[]
  topWrongQuestions: WrongQuestion[]
  weakKnowledgePoints: WeakPoint[]
}

/** 复核表单的本地编辑态。 */
export interface ReviewForm {
  teacher_is_correct: boolean
  teacher_score: string
  teacher_note: string
}

/** 按正确率（0~1）返回文字配色 class。 */
export const scoreColor = (rate: number) =>
  rate >= 0.8 ? 'text-success' : rate >= 0.6 ? 'text-warning' : 'text-danger'

/** 解析题目选项 JSON 字符串，失败返回空数组。 */
export const parsedOptions = (optStr: string): string[] => {
  try { return JSON.parse(optStr) } catch { return [] }
}
