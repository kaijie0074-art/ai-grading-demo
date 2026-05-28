'use client'

import Link from 'next/link'
import { ChevronLeft, Users, Target, AlertTriangle, Loader2 } from 'lucide-react'
import { StatCard, Avatar } from '@/components/ui'
import { useApi } from '@/hooks/useApi'

interface ClassDetail {
  id: number
  name: string
  subject: string
  grade: string
  student_count: number
  created_at: string
}

interface StudentItem {
  id: number
  name: string
  grading_count: number
  correctness_rate: number
}

interface ClassAnalytics {
  totalGraded: number
  totalWrong: number
  avgCorrectness: number
  topErrorTags: { tag: string; count: number }[]
}

interface ClassDetailResponse {
  classInfo: ClassDetail | null
  students: StudentItem[]
  analytics: ClassAnalytics | null
}

export default function ClassDetailPage({ params }: { params: { id: string } }) {
  const { data, loading, error } = useApi<ClassDetailResponse>(`/api/classes/${params.id}`)
  const classInfo = data?.classInfo ?? null
  const students = data?.students || []
  const analytics = data?.analytics ?? null

  if (loading) {
    return (
      <div className="py-20 text-center text-n-400 inline-flex items-center justify-center gap-2 w-full">
        <Loader2 size={16} className="animate-spin" /> 加载班级详情...
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-4">
        <div className="bg-danger-soft border border-danger/20 rounded-lg p-4 text-danger text-sm">{error}</div>
        <Link href="/classes" className="text-teacher-fg hover:underline text-sm">← 返回班级列表</Link>
      </div>
    )
  }

  if (!classInfo) return null

  const meta: string[] = []
  if (classInfo.subject) meta.push(classInfo.subject)
  if (classInfo.grade) meta.push(classInfo.grade)
  meta.push(`${students.length} 名学生`)

  const accTone = (rate: number): 'success' | 'warning' | 'danger' =>
    rate >= 80 ? 'success' : rate >= 60 ? 'warning' : 'danger'

  return (
    <div className="space-y-6">
      {/* 面包屑 */}
      <nav className="flex items-center gap-1.5 text-[12.5px] text-n-500">
        <Link href="/classes" className="hover:text-n-700 inline-flex items-center gap-1">
          <ChevronLeft size={12} /> 班级
        </Link>
        <span className="text-n-300">/</span>
        <span className="text-n-900 font-medium">{classInfo.name}</span>
      </nav>

      {/* Hero 卡：班级 avatar + 名称 + 元信息 + 3 KPI 概览 */}
      <section className="card p-6">
        <div className="flex items-start gap-5 flex-wrap">
          <div className="w-16 h-16 rounded-xl bg-teacher-soft text-teacher-fg flex items-center justify-center text-[20px] font-semibold shrink-0">
            {classInfo.name.slice(0, 2)}
          </div>
          <div className="flex-1 min-w-[200px]">
            <h1 className="text-[24px] font-semibold text-n-900 leading-tight">{classInfo.name}</h1>
            <div className="mt-1.5 text-[12.5px] text-n-500 flex items-center gap-2 flex-wrap font-mono tabular">
              {meta.map((m, i) => (
                <span key={i} className="inline-flex items-center gap-2">
                  {i > 0 ? <span className="text-n-300">·</span> : null}
                  <span>{m}</span>
                </span>
              ))}
              <span className="text-n-300">·</span>
              <span>创建于 {classInfo.created_at?.slice(0, 10) || '—'}</span>
            </div>
          </div>
          {analytics ? (
            <div className="flex items-stretch gap-5 text-right">
              <div>
                <div className="text-[11px] text-n-400">平均正确率</div>
                <div className={`text-[20px] font-mono tabular font-semibold ${analytics.avgCorrectness >= 80 ? 'text-success' : analytics.avgCorrectness >= 60 ? 'text-warning' : 'text-danger'}`}>
                  {analytics.avgCorrectness}<span className="text-[12px] text-n-400 ml-0.5">%</span>
                </div>
              </div>
              <div className="w-px bg-n-200" />
              <div>
                <div className="text-[11px] text-n-400">已批改</div>
                <div className="text-[20px] font-mono tabular font-semibold text-n-800">{analytics.totalGraded}</div>
              </div>
              <div className="w-px bg-n-200" />
              <div>
                <div className="text-[11px] text-n-400">错题数</div>
                <div className="text-[20px] font-mono tabular font-semibold text-danger">{analytics.totalWrong}</div>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* 3 张 KPI 卡 */}
      {analytics ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <StatCard label="平均正确率" value={analytics.avgCorrectness} unit="%" tone={accTone(analytics.avgCorrectness)} icon={Target} />
          <StatCard label="总批改" value={analytics.totalGraded} unit="题" tone="accent" icon={Users} />
          <StatCard label="总错题" value={analytics.totalWrong} unit="题" tone="danger" icon={AlertTriangle} />
        </div>
      ) : null}

      {/* 常见错因 */}
      {analytics && analytics.topErrorTags.length > 0 ? (
        <section className="card">
          <header className="px-4 h-12 border-b border-n-200 flex items-center">
            <h2 className="text-[14px] font-semibold text-n-900">高频错因</h2>
          </header>
          <div className="p-4 flex flex-wrap gap-2">
            {analytics.topErrorTags.map(tag => (
              <span key={tag.tag} className="chip bg-n-100 text-n-700">
                {tag.tag} <span className="ml-0.5 font-mono tabular text-[10.5px] opacity-70">× {tag.count}</span>
              </span>
            ))}
          </div>
        </section>
      ) : null}

      {/* 学生列表 */}
      <section className="card">
        <header className="px-4 h-12 border-b border-n-200 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-n-900">
            学生列表 <span className="text-n-400 font-mono tabular ml-1">({students.length})</span>
          </h2>
        </header>
        {students.length === 0 ? (
          <div className="py-10 text-center text-n-400 text-[13px]">该班级暂无学生</div>
        ) : (
          <ul className="divide-y divide-n-150">
            {students.map(stu => {
              const rate = stu.correctness_rate
              const tone = rate >= 80 ? 'success' : rate >= 60 ? 'warning' : 'danger'
              return (
                <li key={stu.id} className="px-4 py-3 flex items-center gap-3 hover:bg-n-50 transition">
                  <Avatar name={stu.name} size={32} />
                  <Link href={`/students/${stu.id}`} className="text-[13.5px] text-n-900 font-medium hover:text-teacher-fg flex-1 min-w-0 truncate">{stu.name}</Link>
                  <span className="shrink-0 text-[11.5px] text-n-500 font-mono tabular w-16 text-right">
                    {stu.grading_count} 次
                  </span>
                  <div className="shrink-0 w-32">
                    {stu.grading_count > 0 ? (
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1 bg-n-100 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full ${tone === 'success' ? 'bg-success' : tone === 'warning' ? 'bg-warning' : 'bg-danger'}`} style={{ width: `${Math.max(0, Math.min(100, rate))}%` }} />
                        </div>
                        <span className={`text-[12px] font-mono tabular font-semibold w-10 text-right ${tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : 'text-danger'}`}>{rate}%</span>
                      </div>
                    ) : (
                      <span className="text-n-400 text-[11.5px] block text-right">暂无数据</span>
                    )}
                  </div>
                  <Link
                    href={`/students/${stu.id}`}
                    className="shrink-0 ml-2 text-[12px] text-teacher-fg hover:underline"
                  >
                    详情
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
