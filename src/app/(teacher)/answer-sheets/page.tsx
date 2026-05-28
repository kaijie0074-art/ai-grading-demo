'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { FileText, Plus, Trash2, Loader2, Eye, FileBadge2 } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast, useConfirm } from '@/components/ui'

interface SheetListItem {
  id: number
  template_id: string
  paper_name: string
  layout_version: string
  created_at: string
}

export default function AnswerSheetsListPage() {
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const { data: sheets = [], loading, refetch } = useApi<SheetListItem[]>('/api/answer-sheets')
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const handleDelete = async (id: number, name: string) => {
    if (!(await confirm({ message: `确定删除答题卡 "${name}"？`, danger: true }))) return
    setDeletingId(id)
    try {
      await apiSend(`/api/answer-sheets/${id}`, 'DELETE')
      refetch()
    } catch (err) { toast(errorMessage(err, '删除失败'), 'error') }
    setDeletingId(null)
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-5xl mx-auto px-4">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-n-900 inline-flex items-center gap-2">
              <FileBadge2 size={22} className="text-teacher" /> 答题卡
            </h1>
            <p className="text-sm text-n-500 mt-1">为周测 / 作业生成可打印的标准化答题卡（AI 友好版式）</p>
          </div>
          <Link
            href="/answer-sheets/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm font-medium"
          >
            <Plus size={15} /> 新建答题卡
          </Link>
        </div>

        {loading ? (
          <div className="py-20 text-center text-n-400 inline-flex items-center justify-center gap-2 w-full">
            <Loader2 size={16} className="animate-spin" /> 加载中...
          </div>
        ) : sheets.length === 0 ? (
          <div className="bg-white border border-n-200 rounded-lg p-12 text-center">
            <FileText size={36} className="mx-auto text-n-300 mb-3" />
            <p className="text-sm text-n-600 mb-4">还没有答题卡，点击右上角"新建答题卡"开始</p>
            <Link
              href="/answer-sheets/new"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm"
            >
              <Plus size={15} /> 新建答题卡
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {sheets.map((s) => (
              <div key={s.id} className="bg-white border border-n-200 rounded-lg p-4 hover:border-teacher/40 transition">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-[15px] font-medium text-n-900 truncate">{s.paper_name}</h3>
                    <p className="text-[11.5px] text-n-500 mt-1 font-mono">{s.template_id}</p>
                    <p className="text-[11.5px] text-n-400 mt-0.5">{s.created_at}</p>
                  </div>
                  <button
                    onClick={() => handleDelete(s.id, s.paper_name)}
                    disabled={deletingId === s.id}
                    className="text-n-400 hover:text-danger p-1"
                    aria-label="删除"
                  >
                    {deletingId === s.id ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                  </button>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => router.push(`/answer-sheets/${s.id}`)}
                    className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-n-200 text-[12.5px] text-n-700 hover:bg-n-50"
                  >
                    <Eye size={12} /> 预览 / 打印
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  )
}
