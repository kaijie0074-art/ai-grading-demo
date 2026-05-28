'use client'

import Link from 'next/link'
import { GraduationCap, Users, Heart, ChevronRight, Sparkles } from 'lucide-react'

export default function PortalPage() {
  return (
    <div className="min-h-screen bg-n-50 flex flex-col">
      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-sm">
          {/* Brand */}
          <div className="text-center mb-10">
            <div className="w-16 h-16 rounded-2xl bg-teacher text-white flex items-center justify-center mx-auto mb-5 text-[24px] font-bold tracking-tight">
              砺
            </div>
            <h1 className="text-[24px] font-semibold text-n-900 tracking-tight">砺学 · 教培辅助系统</h1>
            <p className="text-[13px] text-n-500 mt-1.5 inline-flex items-center gap-1">
              <Sparkles size={12} className="text-ai" /> AI 辅助批改、错题分析与学情诊断
            </p>
          </div>

          {/* Portal cards */}
          <div className="space-y-3">
            <Link
              href="/teacher/workbench"
              className="block bg-white rounded-xl border border-n-200 p-4 hover:border-teacher hover:shadow-overlay active:scale-[0.99] transition group"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-teacher-soft text-teacher-fg flex items-center justify-center shrink-0">
                  <Users size={22} strokeWidth={1.75} />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[15px] font-semibold text-n-900">教师端</p>
                  <p className="text-[12px] text-n-500 mt-0.5">作业管理 · 数据看板 · 学情诊断</p>
                </div>
                <ChevronRight size={18} className="text-n-300 ml-auto group-hover:text-teacher transition" />
              </div>
            </Link>

            <Link
              href="/s"
              className="block bg-white rounded-xl border border-n-200 p-4 hover:border-student hover:shadow-overlay active:scale-[0.99] transition group"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-student-soft text-student-fg flex items-center justify-center shrink-0">
                  <GraduationCap size={22} strokeWidth={1.75} />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[15px] font-semibold text-n-900">学生端</p>
                  <p className="text-[12px] text-n-500 mt-0.5">完成作业 · 错题巩固 · 同类练习</p>
                </div>
                <ChevronRight size={18} className="text-n-300 ml-auto group-hover:text-student transition" />
              </div>
            </Link>

            <Link
              href="/p"
              className="block bg-white rounded-xl border border-n-200 p-4 hover:border-parent hover:shadow-overlay active:scale-[0.99] transition group"
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-xl bg-parent-soft text-parent-fg flex items-center justify-center shrink-0">
                  <Heart size={22} strokeWidth={1.75} />
                </div>
                <div className="text-left min-w-0">
                  <p className="text-[15px] font-semibold text-n-900">家长端</p>
                  <p className="text-[12px] text-n-500 mt-0.5">学习档案 · 周报查看 · 成长追踪</p>
                </div>
                <ChevronRight size={18} className="text-n-300 ml-auto group-hover:text-parent transition" />
              </div>
            </Link>
          </div>

          <p className="text-center text-[11.5px] text-n-400 mt-10 font-mono">v1.0 · 内部使用</p>
        </div>
      </div>
    </div>
  )
}
