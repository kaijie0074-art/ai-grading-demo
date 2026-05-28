'use client'

// item 3: 新教师上手引导
// 工作台顶部的引导清单：跑通「班级→学生→题库→作业」教学闭环。
// 全部完成后自动隐藏；也可手动收起（localStorage 记忆）。

import { useState } from 'react'
import Link from 'next/link'
import { Check, X, Users, GraduationCap, BookOpen, ListTodo, ArrowRight } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useApi } from '@/hooks/useApi'

interface OnboardingData {
  classes: number
  students: number
  questions: number
  homeworks: number
}

interface Step {
  label: string
  desc: string
  icon: LucideIcon
  href: string
  done: boolean
}

const DISMISS_KEY = 'teacher-onboarding-dismissed'

export default function TeacherOnboarding() {
  const { data } = useApi<OnboardingData>('/api/teacher/onboarding')
  const [dismissed, setDismissed] = useState(() => {
    if (typeof window === 'undefined') return false
    return localStorage.getItem(DISMISS_KEY) === '1'
  })

  if (!data || dismissed) return null

  const steps: Step[] = [
    { label: '创建班级', desc: '把学生组织到班级里', icon: Users, href: '/classes', done: data.classes > 0 },
    { label: '添加学生', desc: '录入名单，支持批量粘贴导入', icon: GraduationCap, href: '/students', done: data.students > 0 },
    { label: '导入题目', desc: '上传文档，AI 自动拆题入库', icon: BookOpen, href: '/questions', done: data.questions > 0 },
    { label: '布置作业', desc: '从题库选题，生成学生作业链接', icon: ListTodo, href: '/objective-homeworks', done: data.homeworks > 0 },
  ]
  const doneCount = steps.filter(s => s.done).length
  // 全部完成 → 教师已上手，不再打扰
  if (doneCount === steps.length) return null

  const nextIdx = steps.findIndex(s => !s.done)

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, '1')
    setDismissed(true)
  }

  return (
    <section className="card overflow-hidden border-teacher/30 bg-teacher-soft/30">
      <header className="px-4 h-12 border-b border-teacher/15 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[14px] font-semibold text-n-900">新手上路</h2>
          <span className="text-[11.5px] text-n-500">
            完成这 4 步，跑通教学闭环 · 已完成 <span className="font-mono tabular font-semibold text-teacher-fg">{doneCount}</span>/{steps.length}
          </span>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="w-7 h-7 rounded hover:bg-teacher/10 flex items-center justify-center text-n-400"
          aria-label="收起引导"
          title="收起，不再显示"
        >
          <X size={14} />
        </button>
      </header>
      <ol className="divide-y divide-teacher/10">
        {steps.map((s, i) => {
          const isNext = i === nextIdx
          return (
            <li key={s.label} className="px-4 py-3 flex items-center gap-3">
              <span
                className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                  s.done
                    ? 'bg-success text-white'
                    : isNext
                      ? 'bg-teacher text-white'
                      : 'bg-white border border-n-200 text-n-400'
                }`}
              >
                {s.done ? <Check size={14} strokeWidth={3} /> : <s.icon size={14} strokeWidth={1.9} />}
              </span>
              <div className="min-w-0 flex-1">
                <div className={`text-[13.5px] ${s.done ? 'text-n-400 line-through' : 'text-n-900 font-medium'}`}>
                  {i + 1}. {s.label}
                </div>
                {!s.done && <div className="text-[11.5px] text-n-500 mt-0.5">{s.desc}</div>}
              </div>
              {s.done ? (
                <span className="text-[11.5px] text-success shrink-0">已完成</span>
              ) : isNext ? (
                <Link
                  href={s.href}
                  className="shrink-0 inline-flex items-center gap-1 h-7 px-2.5 rounded bg-teacher text-white text-[12px] hover:opacity-90"
                >
                  去完成 <ArrowRight size={12} />
                </Link>
              ) : (
                <Link href={s.href} className="shrink-0 text-[12px] text-n-400 hover:text-teacher-fg">
                  待完成
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
