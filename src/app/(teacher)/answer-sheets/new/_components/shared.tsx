'use client'

/**
 * 新建答题卡各区块共用的基座：列表类型、草稿常量与判断、题型选项、
 * 多选组合工具，以及小展示原语（Card / Field / Checkbox）。
 * 原 answer-sheets/new/page.tsx 单文件 762 行，按主题拆分后此文件收敛公共部分。
 */

import { DEFAULT_CONFIG, type AnswerSheetConfig, type AnswerSheetQuestionType } from '@/lib/answer-sheet'

export interface ClassListItem { id: number; name: string }
export interface StudentListItem { id: number; name: string; student_no?: string }

export const DRAFT_KEY = 'answer-sheet-new-draft-v1'

/** 判断草稿是否真有内容（不是初次进表单的空状态），有内容才显示"已恢复草稿"横幅 */
export function hasMeaningfulDraft(cfg: AnswerSheetConfig): boolean {
  if (cfg.paper_name && cfg.paper_name.trim()) return true
  if (cfg.subject || cfg.grade || cfg.exam_batch) return true
  if (cfg.correct_answers && Object.keys(cfg.correct_answers).length > 0) return true
  if (cfg.knowledge_points && Object.keys(cfg.knowledge_points).length > 0) return true
  if (cfg.questions && cfg.questions.length > 0) {
    const d = DEFAULT_CONFIG.questions[0]
    const first = cfg.questions[0]
    // 跟默认题组（1-20 单选）不一样 → 算有改动
    if (cfg.questions.length > 1) return true
    if (first.type !== d.type || first.start_no !== d.start_no || first.end_no !== d.end_no) return true
  }
  return false
}

export const TYPE_OPTIONS: { value: AnswerSheetQuestionType; label: string; defaultOptions: string[] }[] = [
  { value: 'single_choice', label: '单选题', defaultOptions: ['A', 'B', 'C', 'D'] },
  { value: 'multi_choice', label: '多选题', defaultOptions: ['A', 'B', 'C', 'D'] },
  { value: 'judge', label: '判断题', defaultOptions: ['对', '错'] },
  { value: 'fill_blank', label: '填空题', defaultOptions: [] },
]

export function buildMultiChoiceCombos(options: string[]): string[] {
  const out: string[] = []
  const n = options.length
  for (let mask = 1; mask < (1 << n); mask++) {
    let s = ''
    for (let i = 0; i < n; i++) if (mask & (1 << i)) s += options[i]
    out.push(s)
  }
  return out
}

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-n-200 rounded-lg p-4">
      <h3 className="text-[13px] font-bold text-n-800 mb-3">{title}</h3>
      <div className="space-y-3">{children}</div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-[11.5px] text-n-500 mb-1">{label}</label>
      {children}
    </div>
  )
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-[13px] text-n-700 cursor-pointer">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="w-4 h-4 accent-teacher"
      />
      {label}
    </label>
  )
}
