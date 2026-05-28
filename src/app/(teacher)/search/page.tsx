'use client'

// P1-C: 工作台搜索框接入。并行拉学生 / 班级 / 客观题作业三类列表，前端按 keyword 过滤。
// 由于上游 API 不一定支持 keyword 参数，这里统一拿全量后做 client-side filter。
// 每类最多展示 10 条。

import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Users, GraduationCap, ClipboardList, Search } from 'lucide-react'
import { useApi } from '@/hooks/useApi'

interface StudentItem {
  id: number
  name: string
  class_name: string | null
}

interface ClassItem {
  id: number
  name: string
  subject?: string
  grade?: string
}

interface HomeworkItem {
  id: number
  title: string
  class_name?: string
  subject?: string
}

const MAX_PER_GROUP = 10

export default function SearchPage() {
  const searchParams = useSearchParams()
  const q = (searchParams?.get('q') || '').trim()

  // 由于上游 API 不一定支持 keyword 参数，拿全量后做 client-side filter；q 为空时跳过请求
  const { data: students = [], loading: studentsLoading } = useApi<StudentItem[]>(q ? '/api/students' : null)
  const { data: classes = [], loading: classesLoading } = useApi<ClassItem[]>(q ? '/api/classes' : null)
  const { data: homeworks = [], loading: homeworksLoading } = useApi<HomeworkItem[]>(q ? '/api/objective-homeworks' : null)
  const loading = studentsLoading || classesLoading || homeworksLoading

  const kw = q.toLowerCase()
  const matchedStudents = q
    ? students.filter(s => `${s.name || ''} ${s.class_name || ''}`.toLowerCase().includes(kw)).slice(0, MAX_PER_GROUP)
    : []
  const matchedClasses = q
    ? classes.filter(c => `${c.name || ''} ${c.subject || ''} ${c.grade || ''}`.toLowerCase().includes(kw)).slice(0, MAX_PER_GROUP)
    : []
  const matchedHomeworks = q
    ? homeworks.filter(h => `${h.title || ''} ${h.class_name || ''} ${h.subject || ''}`.toLowerCase().includes(kw)).slice(0, MAX_PER_GROUP)
    : []

  const totalMatched = matchedStudents.length + matchedClasses.length + matchedHomeworks.length

  if (!q) {
    return (
      <div className="py-20 text-center text-n-500">
        <Search className="mx-auto mb-3 text-n-300" size={36} />
        <p className="text-sm">在顶部搜索框输入关键词后回车开始搜索</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-n-900">搜索结果</h1>
        <p className="text-xs text-n-500 mt-1">关键词：<span className="text-teacher-fg font-medium">{q}</span> · 共匹配 {totalMatched} 条</p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-n-400 text-sm">
          <span className="inline-block w-4 h-4 border-2 border-n-200 border-t-teacher rounded-full animate-spin align-middle mr-2"></span>
          搜索中...
        </div>
      ) : totalMatched === 0 ? (
        <div className="py-16 text-center text-n-400 text-sm">没有匹配的学生、班级或作业</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 学生 */}
          <section className="bg-white border border-n-200 rounded-lg overflow-hidden">
            <header className="px-3 py-2 border-b bg-n-50 flex items-center gap-2 text-[13px] font-medium text-n-700">
              <GraduationCap size={14} />
              <span>学生</span>
              <span className="text-n-400 font-mono tabular">{matchedStudents.length}</span>
            </header>
            <ul className="divide-y">
              {matchedStudents.length === 0 ? (
                <li className="px-3 py-4 text-xs text-n-400 text-center">无匹配</li>
              ) : (
                matchedStudents.map(s => (
                  <li key={s.id}>
                    <Link
                      href={`/students`}
                      className="block px-3 py-2 hover:bg-n-50 text-sm"
                    >
                      <div className="text-n-800 font-medium truncate">{s.name}</div>
                      <div className="text-xs text-n-500 mt-0.5 truncate">{s.class_name || '未分班'}</div>
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </section>

          {/* 班级 */}
          <section className="bg-white border border-n-200 rounded-lg overflow-hidden">
            <header className="px-3 py-2 border-b bg-n-50 flex items-center gap-2 text-[13px] font-medium text-n-700">
              <Users size={14} />
              <span>班级</span>
              <span className="text-n-400 font-mono tabular">{matchedClasses.length}</span>
            </header>
            <ul className="divide-y">
              {matchedClasses.length === 0 ? (
                <li className="px-3 py-4 text-xs text-n-400 text-center">无匹配</li>
              ) : (
                matchedClasses.map(c => (
                  <li key={c.id}>
                    <Link
                      href={`/classes/${c.id}`}
                      className="block px-3 py-2 hover:bg-n-50 text-sm"
                    >
                      <div className="text-n-800 font-medium truncate">{c.name}</div>
                      <div className="text-xs text-n-500 mt-0.5 truncate">
                        {[c.subject, c.grade].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </section>

          {/* 作业 */}
          <section className="bg-white border border-n-200 rounded-lg overflow-hidden">
            <header className="px-3 py-2 border-b bg-n-50 flex items-center gap-2 text-[13px] font-medium text-n-700">
              <ClipboardList size={14} />
              <span>客观题作业</span>
              <span className="text-n-400 font-mono tabular">{matchedHomeworks.length}</span>
            </header>
            <ul className="divide-y">
              {matchedHomeworks.length === 0 ? (
                <li className="px-3 py-4 text-xs text-n-400 text-center">无匹配</li>
              ) : (
                matchedHomeworks.map(h => (
                  <li key={h.id}>
                    <Link
                      href={`/objective-homeworks/${h.id}`}
                      className="block px-3 py-2 hover:bg-n-50 text-sm"
                    >
                      <div className="text-n-800 font-medium truncate">{h.title}</div>
                      <div className="text-xs text-n-500 mt-0.5 truncate">
                        {[h.class_name, h.subject].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </section>
        </div>
      )}
    </div>
  )
}
