'use client'

import { UserCheck } from 'lucide-react'
import type { HomeworkData } from './shared'

/**
 * Phase: Start —— 查看作业概要后开始答题。
 * 已登录学生（nameLocked）直接用登录身份，不再重复输姓名；未登录才显示输入框。
 */
export function StartPhase({
  hw,
  totalQuestions,
  studentName,
  setStudentName,
  nameLocked,
  handleStart,
}: {
  hw: HomeworkData
  totalQuestions: number
  studentName: string
  setStudentName: (v: string) => void
  nameLocked: boolean
  handleStart: () => void
}) {
  return (
    <div className="min-h-screen bg-n-50">
      {/* Hero：student 渐变作业头部 */}
      <header className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-5 pb-8 rounded-b-3xl">
        <div className="max-w-md mx-auto">
          <div className="text-[12px] text-white/75">在线答题</div>
          <h1 className="mt-1 text-[24px] font-semibold tracking-tight leading-tight">{hw.title}</h1>
          <div className="mt-3 flex items-center gap-3 flex-wrap text-[12px] text-white/85 font-mono tabular">
            {hw.class_name ? <span>{hw.class_name}</span> : null}
            {hw.subject ? <><span className="text-white/40">·</span><span>{hw.subject}</span></> : null}
            <span className="text-white/40">·</span>
            <span>{totalQuestions} 题</span>
            <span className="text-white/40">·</span>
            <span>{hw.questions.reduce((s, q) => s + q.score, 0)} 分</span>
            {hw.deadline ? (
              <>
                <span className="text-white/40">·</span>
                <span>截止 {hw.deadline.replace('T', ' ').slice(5, 16)}</span>
              </>
            ) : null}
          </div>
        </div>
      </header>
      <div className="max-w-md mx-auto px-4 py-6 -mt-4 space-y-4">
        {hw.description ? (
          <div className="bg-white rounded-xl border border-n-200 p-4 text-[13px] text-n-700 leading-relaxed">{hw.description}</div>
        ) : null}

        {nameLocked ? (
          <div className="bg-white rounded-xl border border-n-200 p-4 shadow-overlay flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-student-soft text-student flex items-center justify-center shrink-0">
              <UserCheck size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-n-500">以本人身份作答</div>
              <div className="text-[15px] font-medium text-n-900 truncate">{studentName}</div>
            </div>
            <a href="/s" className="text-[12px] text-n-400 hover:text-student shrink-0">不是我？</a>
          </div>
        ) : (
          <div className="bg-white rounded-xl border border-n-200 p-5 shadow-overlay">
            <label className="block text-[12.5px] font-medium text-n-700 mb-2">你的姓名</label>
            <input
              type="text"
              value={studentName}
              onChange={e => setStudentName(e.target.value)}
              placeholder="请输入姓名"
              className="w-full h-12 px-4 rounded-xl border border-n-200 bg-white text-[15px] outline-none focus:border-student transition"
            />
          </div>
        )}

        <button
          onClick={handleStart}
          className="w-full py-4 bg-student text-white text-[15px] font-semibold rounded-xl shadow-cta active:scale-[0.99] transition"
        >
          开始答题
        </button>
      </div>
    </div>
  )
}
