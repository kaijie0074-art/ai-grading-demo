'use client'

import { Users, GraduationCap, ClipboardCheck, Target, Star } from 'lucide-react'
import { StatCard } from '@/components/ui'
import { useApi } from '@/hooks/useApi'
import { Shell, Loading, ErrorLine, EntryCard, type NavFn } from './shared'

interface KeyStatsData {
  total: number
  lesson_prep_count: number
  by_class: Array<{ class_id: number | null; class_name: string; count: number; top_kp: Array<{ knowledge_point: string; count: number }> }>
  by_knowledge_point: Array<{ knowledge_point: string; count: number; sample_class: string[] }>
  by_difficulty: Array<{ difficulty: number; count: number }>
}

// ========== 总览 ==========
export function Overview({ nav }: { nav: NavFn }) {
  const { data, loading, error } = useApi<{ stats: { classCount: number; studentCount: number; homeworkCount: number; submissionCount: number } }>('/api/dashboard?view=overview')
  const { data: keyStats } = useApi<KeyStatsData>('/api/teacher/key-question-stats')

  if (loading) return <Shell title="数据看板" subtitle="跨班级横向对比 · 知识点掌握热力 · 错因诊断"><Loading /></Shell>
  if (error || !data) return <Shell title="数据看板" subtitle="跨班级横向对比 · 知识点掌握热力 · 错因诊断"><ErrorLine message={error} /></Shell>

  return (
    <Shell title="数据看板" subtitle="跨班级横向对比 · 知识点掌握热力 · 错因诊断">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <StatCard label="班级数" value={data.stats.classCount} unit="个" icon={Users} tone="accent" />
        <StatCard label="学生数" value={data.stats.studentCount} unit="名" icon={GraduationCap} tone="info" />
        <StatCard label="作业数" value={data.stats.homeworkCount} unit="次" icon={ClipboardCheck} tone="success" />
        <StatCard label="提交次数" value={data.stats.submissionCount} unit="次" icon={Target} tone="warning" />
        <StatCard label="备课重点题" value={keyStats?.total ?? 0} unit="道" icon={Star} tone="warning" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <EntryCard
          icon={Users}
          title="按班级分类"
          description="查看每个班级的学生数据和成绩分析"
          onClick={() => nav({ view: 'classes' })}
        />
        <EntryCard
          icon={GraduationCap}
          title="按学生分类"
          description="查看每个学生的提交记录和错题分析"
          onClick={() => nav({ view: 'students' })}
        />
      </div>

      {keyStats && keyStats.total > 0 && (
        <div className="bg-white border border-n-200 rounded-lg p-5">
          <div className="flex items-center gap-2 mb-3">
            <Star size={18} className="text-warning fill-warning" />
            <h2 className="text-[16px] font-semibold text-n-900">备课重点题（预测易错点）</h2>
            <span className="text-[12px] text-n-400">来自 {keyStats.lesson_prep_count} 份备课</span>
          </div>
          <p className="text-[12.5px] text-n-500 mb-4">
            老师在备课时 ⭐ 标记的题——这些是预测学生最容易错的重点。下方按班级 / 考点拆分，可作为优先讲解 + 推送同类题练习的依据。
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <div className="text-[13px] font-medium text-n-800 mb-2">按班级</div>
              {keyStats.by_class.length === 0 ? (
                <div className="text-[12px] text-n-400">暂无</div>
              ) : (
                <ul className="space-y-1.5">
                  {keyStats.by_class.map(c => (
                    <li key={String(c.class_id)} className="flex items-center justify-between gap-2 text-[12.5px]">
                      <button
                        onClick={() => c.class_id != null && nav({ view: 'class', class_id: String(c.class_id) })}
                        className="text-left flex-1 min-w-0 text-n-700 hover:text-teacher truncate"
                        title={`查看班级 ${c.class_name} 详情`}
                      >
                        {c.class_name}
                        {c.top_kp.length > 0 && (
                          <span className="ml-1.5 text-[11px] text-n-400">
                            · {c.top_kp.slice(0, 2).map(k => k.knowledge_point).join(' / ')}
                          </span>
                        )}
                      </button>
                      <span className="font-mono text-warning font-medium shrink-0">{c.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div>
              <div className="text-[13px] font-medium text-n-800 mb-2">按考点（Top {keyStats.by_knowledge_point.length}）</div>
              {keyStats.by_knowledge_point.length === 0 ? (
                <div className="text-[12px] text-n-400">暂无</div>
              ) : (
                <ul className="space-y-1.5">
                  {keyStats.by_knowledge_point.map(kp => (
                    <li key={kp.knowledge_point} className="flex items-center justify-between gap-2 text-[12.5px]">
                      <span className="text-n-700 flex-1 min-w-0 truncate" title={`涉及班级：${kp.sample_class.join('、')}`}>
                        {kp.knowledge_point}
                        {kp.sample_class.length > 0 && (
                          <span className="ml-1.5 text-[11px] text-n-400">
                            · {kp.sample_class[0]}{kp.sample_class.length > 1 ? ` 等${kp.sample_class.length}班` : ''}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-warning font-medium shrink-0">{kp.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {keyStats.by_difficulty.length > 0 && (
            <div className="mt-4 pt-3 border-t border-n-100">
              <div className="text-[12px] text-n-500 mb-1.5">难度分布</div>
              <div className="flex items-center gap-3 flex-wrap">
                {keyStats.by_difficulty.map(d => (
                  <span key={d.difficulty} className="inline-flex items-center gap-1 text-[12px]">
                    <span className="text-warning">{'★'.repeat(d.difficulty)}{'☆'.repeat(5 - d.difficulty)}</span>
                    <span className="text-n-600 font-mono">{d.count}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </Shell>
  )
}
