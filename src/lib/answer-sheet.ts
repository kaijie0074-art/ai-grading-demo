/**
 * 答题卡相关 schema、校验、模板号生成
 *
 * V1 题型：single_choice、multi_choice、judge
 * 选项：单选 / 多选 默认 A-D；判断 默认 ['对','错']
 */

import crypto from 'crypto'
import { normalizeBlankAnswer, normalizeChoiceAnswer } from './answer-normalize'

export type AnswerSheetQuestionType = 'single_choice' | 'multi_choice' | 'judge' | 'fill_blank'

export interface AnswerSheetQuestionGroup {
  type: AnswerSheetQuestionType
  start_no: number
  end_no: number
  options: string[]
}

export interface AnswerSheetStudent {
  id: number
  name: string
  class_name?: string
  student_no?: string
}

export interface AnswerSheetConfig {
  paper_name: string
  subject?: string
  grade?: string
  exam_batch?: string
  show_name: boolean
  show_class: boolean
  show_student_id: boolean
  show_qr: boolean
  page_size: 'A4'
  orientation: 'portrait'
  columns: 1 | 2
  group_every: number
  questions: AnswerSheetQuestionGroup[]
  /** 迭代 2：按学生生成专属卡。空数组 = 通用卡（一张空白） */
  class_id?: number | null
  class_name?: string
  students?: AnswerSheetStudent[]
  /** 迭代 3：标准答案（按题号 key）。
   * - choice：A/B/C/D；multi_choice：AB / ABC 等；judge：对 / 错；fill_blank：文本答案
   * - 没录入答案的题在批改时跳过（识别但不算分） */
  correct_answers?: Record<number, string>
  /** 迭代 3：可选关联到已有客观题作业；前端用来一键拉取答案 */
  linked_homework_id?: number | null
  /** 迭代 4：每题知识点（用于按知识点统计）。key=题号，value=知识点字符串 */
  knowledge_points?: Record<number, string>
}

export const DEFAULT_CONFIG: AnswerSheetConfig = {
  paper_name: '',
  subject: '',
  grade: '',
  exam_batch: '',
  show_name: true,
  show_class: true,
  show_student_id: true,
  show_qr: true,
  page_size: 'A4',
  orientation: 'portrait',
  columns: 2,
  group_every: 5,
  questions: [
    { type: 'single_choice', start_no: 1, end_no: 20, options: ['A', 'B', 'C', 'D'] },
  ],
  class_id: null,
  class_name: '',
  students: [],
}

/**
 * 校验配置。错误抛 Error。
 * - paper_name 非空
 * - 至少 1 个题组
 * - 每个题组 start ≤ end，options 非空
 * - 全局题号不重叠（任意两组区间无交集）
 * - V1：单页题量 ≤ 50（超出建议拆卷）
 */
export function validateConfig(cfg: Partial<AnswerSheetConfig>): asserts cfg is AnswerSheetConfig {
  if (!cfg.paper_name || !cfg.paper_name.trim()) {
    throw new Error('试卷名称必填')
  }
  const groups = cfg.questions
  if (!Array.isArray(groups) || groups.length === 0) {
    throw new Error('至少配置一类题型')
  }
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i]
    if (!['single_choice', 'multi_choice', 'judge', 'fill_blank'].includes(g.type)) {
      throw new Error(`第 ${i + 1} 类题型不支持`)
    }
    if (!Number.isInteger(g.start_no) || !Number.isInteger(g.end_no)) {
      throw new Error(`第 ${i + 1} 类题号必须是整数`)
    }
    if (g.start_no < 1) throw new Error(`第 ${i + 1} 类起始题号必须从 1 开始`)
    if (g.start_no > g.end_no) throw new Error(`第 ${i + 1} 类起始题号不能大于结束题号`)
    // 填空题 options 可以为空（V1 写答区不依赖选项）；其他题型至少 1 个选项
    if (g.type !== 'fill_blank' && (!Array.isArray(g.options) || g.options.length === 0)) {
      throw new Error(`第 ${i + 1} 类选项不能为空`)
    }
    if (g.type === 'fill_blank' && !Array.isArray(g.options)) {
      g.options = []
    }
  }
  // 重叠校验
  const sorted = [...groups].sort((a, b) => a.start_no - b.start_no)
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start_no <= sorted[i - 1].end_no) {
      throw new Error(`题号 ${sorted[i].start_no} 与前一组（${sorted[i - 1].start_no}-${sorted[i - 1].end_no}）重叠`)
    }
  }
  const totalQuestions = groups.reduce((sum, g) => sum + (g.end_no - g.start_no + 1), 0)
  if (totalQuestions > 50) {
    throw new Error(`V1 单页最多 50 题，当前 ${totalQuestions} 题，请拆分试卷`)
  }
}

/** 生成 template_id：sheet_v1_xxxxxxxx（8 字符 hex） */
export function generateTemplateId(): string {
  return `sheet_v1_${crypto.randomBytes(4).toString('hex')}`
}

/**
 * 把扁平 question groups 展开成 [{ no, type, options }, ...] 用于渲染
 */
export interface AnswerSheetQuestion {
  no: number
  type: AnswerSheetQuestionType
  options: string[]
}
/** 标准化学生答案与正确答案做比对 */
export function compareAnswer(qType: string, correct: string, student: string): boolean {
  if (!correct || !student) return false
  if (qType === 'single_choice' || qType === 'judge') {
    // 视觉识别可能返回小写 'a'，标答多为大写 'A'，必须忽略大小写
    return normalizeChoiceAnswer(correct) === normalizeChoiceAnswer(student)
  }
  if (qType === 'multi_choice') {
    const sortLetters = (s: string) => s.replace(/[^A-Za-z]/g, '').toUpperCase().split('').sort().join('')
    return sortLetters(correct) === sortLetters(student)
  }
  if (qType === 'fill_blank') {
    // 与 objective_homeworks 主路径共用 normalizeBlankAnswer，避免两边判分行为漂移
    return normalizeBlankAnswer(correct) === normalizeBlankAnswer(student)
  }
  return false
}

export function expandQuestions(cfg: AnswerSheetConfig): AnswerSheetQuestion[] {
  const out: AnswerSheetQuestion[] = []
  const sorted = [...cfg.questions].sort((a, b) => a.start_no - b.start_no)
  for (const g of sorted) {
    for (let no = g.start_no; no <= g.end_no; no++) {
      out.push({ no, type: g.type, options: g.options })
    }
  }
  return out
}
