'use client'

/**
 * 客观题作业页各组件共用基座：interface/type、空题常量、题库/试卷题转换工具。
 * 原 objective-homeworks/page.tsx 单文件 952 行，按主题拆分后此文件收敛公共部分。
 */

export interface ObjectiveHomework {
  id: number
  title: string
  class_id: number
  class_name: string
  subject: string
  description: string
  status: string
  deadline?: string | null
  question_count: number
  submission_count: number
  created_at: string
}

export interface ClassItem {
  id: number
  name: string
}

export interface QuestionForm {
  question_type: 'choice' | 'blank'
  question_text: string
  options: string[]
  standard_answer: string
  acceptable_answers: string
  knowledge_point: string
  explanation: string
  score: number
}

// P3-B: 从题库选题用
export interface BankQuestion {
  id: number
  subject: string
  grade: string
  knowledge_point: string
  question_text: string
  standard_answer: string
  difficulty: number
  status: string
  created_at: string
}

// P3-B: 从试卷选题用
export interface ExamImportItem {
  id: number
  file_name: string
  subject: string
  grade: string
  class_name: string
  status: string
  imported_count: number
  created_at: string
}

export interface ImportedQuestion {
  id: number
  exam_import_id: number
  question_type: string  // 'choice' | 'blank' | 'unknown'
  question_text: string
  options: string  // JSON string of object {A,B,C,D} or array
  standard_answer: string
  knowledge_point: string
  explanation: string
  difficulty: string
}

export const emptyQuestion = (): QuestionForm => ({
  question_type: 'choice',
  question_text: '',
  options: ['', '', '', ''],
  standard_answer: '',
  acceptable_answers: '',
  knowledge_point: '',
  explanation: '',
  score: 5,
})

// 把题库 / 试卷题转成创建作业的 QuestionForm 结构
// 默认每题 5 分（用户要求）
export function bankQuestionToForm(q: BankQuestion): QuestionForm {
  return {
    question_type: 'choice',  // 题库默认选择题（题库没存题型）；老师可以切换
    question_text: q.question_text || '',
    options: ['', '', '', ''],
    standard_answer: q.standard_answer || '',
    acceptable_answers: '',
    knowledge_point: q.knowledge_point || '',
    explanation: '',
    score: 5,
  }
}

/**
 * 把 [图片N] 占位符替换为绝对路径的 markdown image 语法。
 *
 * 这样 objective_questions.question_text 是自包含的（不需要再额外关联 exam_imports.images_dir），
 * 学生答题、错题本、教师端都能直接渲染。
 *
 * imagesDir 形如 "public/uploads/exam_1778745514056/images"，
 * 转 public URL 时把开头的 "public/" 去掉。
 *
 * imgExtMap：{ "1": "jpeg", "3": "png" } —— 后端落盘时记录的真实扩展名。
 *   - DOCX 内嵌 .jpg / .jpeg 图片落盘成 img_N.jpg / .jpeg，前端必须按真实扩展名拼 URL，
 *     否则永远 404（QuestionText 的 onError fallback 虽然能救，但是 Network 面板红一片、慢一拍）。
 *   - 没传或某编号缺失时降级为 .png（兼容老数据）；QuestionText 的 onError 兜底还会试 jpeg/jpg。
 */
export function inlineImagePlaceholders(
  text: string,
  imagesDir: string,
  imgExtMap?: Record<string, string> | null,
): string {
  if (!text || !imagesDir) return text
  const baseUrl = '/' + imagesDir.replace(/^public\//, '').replace(/\/$/, '')
  return text.replace(/\[图片(\d+)\]/g, (_, num) => {
    const ext = (imgExtMap && imgExtMap[num]) || 'png'
    return `![图${num}](${baseUrl}/img_${num}.${ext})`
  })
}

export function importedQuestionToForm(
  q: ImportedQuestion,
  imagesDir = '',
  imgExtMap?: Record<string, string> | null,
): QuestionForm {
  // options 可能是 {A:'..', B:'..'} 对象或 ['A. ..', 'B. ..'] 数组
  let optsArr: string[] = ['', '', '', '']
  try {
    const parsed = JSON.parse(q.options || '[]')
    if (Array.isArray(parsed)) {
      optsArr = parsed.length >= 4 ? parsed.slice(0, 4) : [...parsed, ...Array(4 - parsed.length).fill('')]
    } else if (parsed && typeof parsed === 'object') {
      // {A:'..', B:'..', C:'..', D:'..'}
      optsArr = ['A', 'B', 'C', 'D'].map(k => parsed[k] || '')
    }
  } catch { /* 默认空数组 */ }

  // 类型映射：unknown 默认 choice
  const qt: 'choice' | 'blank' = q.question_type === 'blank' ? 'blank' : 'choice'

  // 把 [图片N] 占位符就地替换为 markdown 图片语法（带绝对 URL + 真实扩展名）
  const questionText = inlineImagePlaceholders(q.question_text || '', imagesDir, imgExtMap)
  const optionsConverted = optsArr.map(o => inlineImagePlaceholders(o, imagesDir, imgExtMap))

  return {
    question_type: qt,
    question_text: questionText,
    options: optionsConverted,
    standard_answer: q.standard_answer || '',
    acceptable_answers: '',
    knowledge_point: q.knowledge_point || '',
    explanation: q.explanation || '',
    score: 5,
  }
}
