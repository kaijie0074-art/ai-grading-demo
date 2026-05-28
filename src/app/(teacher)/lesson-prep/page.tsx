'use client'

import { useState } from 'react'
import Link from 'next/link'
import { BookOpen, Plus, Trash2, Loader2, Eye, Star, Users } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast, useConfirm } from '@/components/ui'

interface PrepItem {
  id: number
  paper_name: string
  subject: string
  grade: string
  material_type: string
  class_id: number | null
  class_name: string
  total_items: number
  key_items: number
  created_at: string
  updated_at: string
}

interface ClassListItem { id: number; name: string }

const MATERIAL_TYPE_LABEL: Record<string, string> = {
  exam: '试卷',
  textbook: '教材',
  notes: '笔记',
}

export default function LessonPrepListPage() {
  const toast = useToast()
  const confirm = useConfirm()
  const [filterClass, setFilterClass] = useState<string>('')
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const { data: classes = [] } = useApi<ClassListItem[]>('/api/classes')
  const { data: preps = [], loading, refetch } = useApi<PrepItem[]>(
    `/api/lesson-preps${filterClass ? `?class_id=${filterClass}` : ''}`,
  )

  const handleDelete = async (id: number, name: string) => {
    if (!(await confirm({ message: `确定删除备课 "${name}"？`, danger: true }))) return
    setDeletingId(id)
    try {
      await apiSend(`/api/lesson-preps/${id}`, 'DELETE')
      refetch()
    } catch (err) { toast(errorMessage(err, '删除失败'), 'error') }
    setDeletingId(null)
  }

  // 按班级分组
  const grouped: Record<string, PrepItem[]> = {}
  for (const p of preps) {
    const key = p.class_name || '__未关联班级__'
    if (!grouped[key]) grouped[key] = []
    grouped[key].push(p)
  }
  const groupedKeys = Object.keys(grouped).sort((a, b) => a === '__未关联班级__' ? 1 : b === '__未关联班级__' ? -1 : a.localeCompare(b))

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-5xl mx-auto px-4">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-n-900 inline-flex items-center gap-2">
              <BookOpen size={22} className="text-teacher" /> 备课
            </h1>
            <p className="text-sm text-n-500 mt-1">上传试卷或资料 → AI 解析与批注 → 选重点题深度讲解</p>
          </div>
          <Link
            href="/lesson-prep/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm font-medium"
          >
            <Plus size={15} /> 新建备课
          </Link>
        </div>

        {/* 班级筛选 */}
        <div className="mb-4 flex items-center gap-2">
          <span className="text-[12.5px] text-n-500">按班级筛选：</span>
          <button
            onClick={() => setFilterClass('')}
            className={`px-2.5 h-7 rounded text-[12.5px] ${!filterClass ? 'bg-teacher text-white' : 'bg-white border border-n-200 text-n-700 hover:bg-n-50'}`}
          >全部</button>
          {classes.map(c => (
            <button
              key={c.id}
              onClick={() => setFilterClass(String(c.id))}
              className={`px-2.5 h-7 rounded text-[12.5px] ${filterClass === String(c.id) ? 'bg-teacher text-white' : 'bg-white border border-n-200 text-n-700 hover:bg-n-50'}`}
            >{c.name}</button>
          ))}
        </div>

        {loading ? (
          <div className="py-20 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full">
            <Loader2 size={16} className="animate-spin" /> 加载中...
          </div>
        ) : preps.length === 0 ? (
          <div className="bg-white border border-n-200 rounded-lg p-12 text-center">
            <BookOpen size={36} className="mx-auto text-n-300 mb-3" />
            <p className="text-sm text-n-600 mb-4">还没有备课记录，点击右上角"新建备课"开始</p>
            <Link
              href="/lesson-prep/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm"
            >
              <Plus size={15} /> 新建备课
            </Link>
          </div>
        ) : (
          <div className="space-y-5">
            {groupedKeys.map(gk => (
              <div key={gk}>
                <h3 className="text-[12.5px] font-medium text-n-500 mb-2 inline-flex items-center gap-1.5">
                  <Users size={13} className="text-n-400" />
                  {gk === '__未关联班级__' ? '未关联班级' : gk}
                  <span className="text-n-400">· {grouped[gk].length} 份</span>
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {grouped[gk].map(p => (
                    <div key={p.id} className="bg-white border border-n-200 rounded-lg p-4 hover:border-teacher/40 transition">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <Link href={`/lesson-prep/${p.id}`} className="block">
                            <h3 className="text-[15px] font-medium text-n-900 truncate hover:text-teacher">{p.paper_name}</h3>
                          </Link>
                          <p className="text-[11.5px] text-n-500 mt-1">
                            {[p.subject, p.grade, MATERIAL_TYPE_LABEL[p.material_type] || p.material_type]
                              .filter(Boolean).join(' · ')}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2 text-[11.5px]">
                            <span className="text-n-500">{p.total_items} 条批注</span>
                            {p.key_items > 0 && (
                              <span className="text-warning inline-flex items-center gap-0.5">
                                <Star size={11} fill="currentColor" /> {p.key_items} 道重点
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-n-400 mt-1.5">{p.updated_at}</p>
                        </div>
                        <button
                          onClick={() => handleDelete(p.id, p.paper_name)}
                          disabled={deletingId === p.id}
                          className="text-n-400 hover:text-danger p-1"
                          aria-label="删除"
                        >
                          {deletingId === p.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        </button>
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Link
                          href={`/lesson-prep/${p.id}`}
                          className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-n-200 text-[12.5px] text-n-700 hover:bg-n-50"
                        >
                          <Eye size={12} /> 打开
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
