'use client'

/**
 * 学生画像页各区块共用的基座：数据类型、常量、加载态、小型展示组件。
 * 原 profile/page.tsx 单文件 710 行，按区块拆分后此文件收敛公共部分。
 */

import { Loader2 } from 'lucide-react'

export interface StudentInfo { id: number; name: string; class_name: string | null }
export interface Overview {
  totalHomeworks: number; avgAccuracy: number; totalQuestions: number; totalWrong: number; totalCorrect: number;
  practiceCompletion: number; reviewCompletion: number;
}
export interface AccuracyPoint { date: string; rate: number }
export interface WeakPoint { knowledge_point: string; wrong_count: number; total_count: number; accuracy: number; priority?: string }
export interface WrongQuestion {
  answer_id: number; question_text: string; question_type: string; options: string;
  student_answer: string; standard_answer: string; knowledge_point: string; explanation: string;
  homework_title: string; submitted_at: string;
  primary_error_reason?: string; secondary_error_reason?: string; error_reason_explanation?: string;
  error_reason_confidence?: number; error_reason_source?: string; teacher_confirmed_error_reason?: string;
}
export interface PracticeStats { total: number; completed: number; avgCorrectRate: number }
export interface ReviewStats { total: number; completed: number }
export interface LearningStatus { status: string; label: string }
export interface RecurringError { knowledge_point: string; error_count: number; detail: string }
export interface MasteryStatusStats {
  pending: number; viewed: number; practicing: number; mastered: number; needsReinforcement: number; recurring: number;
}
export interface TopErrorReason { reason: string; count: number }
export interface ProfileData {
  student: StudentInfo; overview: Overview; accuracyTrend: AccuracyPoint[];
  weakPoints: WeakPoint[]; enhancedWeakPoints: WeakPoint[]; wrongQuestions: WrongQuestion[];
  practiceStats: PracticeStats; reviewStats: ReviewStats; learningStatus: LearningStatus;
  strengths: string[]; recurringErrors: RecurringError[]; topErrorReasons: TopErrorReason[];
  masteryStatusStats: MasteryStatusStats; nextStagePath: string[];
}
export interface TeacherNote { id: number; student_id: number; content: string; created_at: string }
export interface FollowUpTask {
  id: number; task_type: string; title: string; description: string;
  priority: string; status: string; suggested_action: string;
  created_at: string; completed_at: string; completed_note: string;
}
export interface AiProfile {
  id: number; student_id: number; parent_summary: string; teacher_suggestion: string;
  priority_knowledge_points: string; next_actions: string; generated_at: string;
}

export const ERROR_REASON_OPTIONS = ['概念不清', '方法不会', '审题失误', '计算错误', '记忆不牢', '迁移失败', '粗心习惯', '表达不规范']

export const statusMap: Record<string, { variant: 'success' | 'info' | 'warning' | 'danger'; desc: string }> = {
  stable: { variant: 'success', desc: '近期学习表现稳定，正确率保持在较高水平，继续保持' },
  normal: { variant: 'info', desc: '学习状态正常，部分知识点还可以进一步提升' },
  needs_reinforcement: { variant: 'danger', desc: '多个知识点需要重点巩固，建议增加针对性练习' },
  fluctuating: { variant: 'warning', desc: '近期成绩波动较大，建议保持规律的学习节奏' },
  insufficient: { variant: 'info', desc: '数据较少，需要更多作业记录来准确分析学习状态' },
}

export function Loading() {
  return (
    <div className="py-20 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full">
      <Loader2 size={15} className="animate-spin" /> 加载学习画像...
    </div>
  )
}

export function MasteryStat({ label, value, tone }: { label: string; value: number; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }) {
  const c = tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'danger' ? 'text-danger' : tone === 'info' ? 'text-info' : 'text-n-700'
  return (
    <div>
      <div className={`text-[22px] font-mono font-semibold tabular ${c} leading-none`}>{value}</div>
      <div className="text-[11px] text-n-500 mt-1">{label}</div>
    </div>
  )
}

export function SmallStatBox({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section className="card">
      <header className="px-5 h-12 border-b border-n-200 flex items-center">
        <h3 className="text-[13.5px] font-semibold text-n-900">{title}</h3>
      </header>
      <div className="p-5 space-y-2">
        {rows.map(([k, v], i) => (
          <div key={i} className="flex items-center justify-between text-[13px]">
            <span className="text-n-500">{k}</span>
            <span className="font-mono tabular text-n-900 font-medium">{v}</span>
          </div>
        ))}
      </div>
    </section>
  )
}
