'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Printer, Loader2, AlertCircle, Camera, CheckCircle, XCircle } from 'lucide-react'
import AnswerSheet from '@/components/answer-sheet/AnswerSheet'
import type { AnswerSheetConfig } from '@/lib/answer-sheet'
import { useApi } from '@/hooks/useApi'

interface ScanHistoryItem {
  id: number
  student_id: number | null
  student_name: string | null
  photo_path: string
  score: number
  total: number
  status: string
  created_at: string
}

interface SheetDetail {
  id: number
  template_id: string
  paper_name: string
  layout_version: string
  created_at: string
  config: AnswerSheetConfig
  qr_data_url: string | null
  qr_per_student?: Record<number, string>
}

export default function AnswerSheetPreviewPage() {
  const params = useParams<{ id: string }>()
  const { data, loading, error } = useApi<SheetDetail>(`/api/answer-sheets/${params.id}`)
  const { data: scans = [] } = useApi<ScanHistoryItem[]>(`/api/answer-sheets/${params.id}/scan`)

  // 全局打印保险：进入答题卡详情页就给 body 加 print-answer-sheet 类，
  // 无论用户用 Cmd+P / WPS"另存为 PDF" / 还是点我们按钮，都按答题卡模式打印
  useEffect(() => {
    document.body.classList.add('print-answer-sheet')
    return () => { document.body.classList.remove('print-answer-sheet') }
  }, [])

  const handlePrint = () => {
    // body 类在路由 mount 时已加，这里直接打印即可
    window.print()
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-5xl mx-auto px-4 text-center text-n-400 inline-flex items-center justify-center gap-2 w-full">
          <Loader2 size={16} className="animate-spin" /> 加载中...
        </div>
      </main>
    )
  }

  if (error || !data) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-5xl mx-auto px-4">
          <div className="bg-danger-soft border border-danger/30 rounded p-3 inline-flex items-start gap-2">
            <AlertCircle size={14} className="text-danger shrink-0 mt-0.5" />
            <p className="text-[13px] text-danger">{error || '答题卡不存在'}</p>
          </div>
          <Link href="/answer-sheets" className="inline-flex items-center gap-1 mt-4 text-[13px] text-n-500 hover:text-n-700">
            <ArrowLeft size={14} /> 返回列表
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-n-50 py-6">
      <div className="max-w-[940px] mx-auto px-4">
        <div className="flex items-center justify-between mb-5 print-hide">
          <div>
            <Link href="/answer-sheets" className="inline-flex items-center gap-1 text-[13px] text-n-500 hover:text-n-700 mb-1">
              <ArrowLeft size={14} /> 返回列表
            </Link>
            <h1 className="text-xl font-bold text-n-900">{data.paper_name}</h1>
            <p className="text-[12px] text-n-500 mt-0.5 font-mono">
              {data.template_id} · 生成于 {data.created_at}
              {data.config.students && data.config.students.length > 0
                ? ` · ${data.config.class_name || '班级'} · ${data.config.students.length} 张专属卡`
                : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href={`/answer-sheets/${params.id}/scan`}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg border border-teacher text-teacher text-[14px] font-medium hover:bg-teacher-soft"
            >
              <Camera size={15} /> 扫描批改
            </Link>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-teacher text-white text-[14px] font-medium hover:opacity-90"
            >
              <Printer size={15} /> 打印 / 导出 PDF
            </button>
          </div>
        </div>

        {/* 答题卡（屏幕上展示有阴影；打印时只渲染这个） */}
        <div className="bg-white shadow-md mx-auto print:shadow-none">
          <AnswerSheet
            config={data.config}
            templateId={data.template_id}
            qrDataUrl={data.qr_data_url}
            qrPerStudent={data.qr_per_student}
          />
        </div>

        <p className="mt-4 text-center text-[11.5px] text-n-500 print-hide">
          浏览器打印对话框里可"另存为 PDF"。建议关闭"页眉/页脚"以保持四角定位标记清晰。
        </p>

        {scans.length > 0 && (
          <div className="mt-8 print-hide">
            <h2 className="text-[14px] font-bold text-n-800 mb-3 inline-flex items-center gap-2">
              <Camera size={15} className="text-teacher" /> 扫描批改记录（{scans.length}）
            </h2>
            <div className="bg-white border border-n-200 rounded-lg overflow-hidden">
              <table className="w-full text-[12.5px]">
                <thead className="bg-n-50">
                  <tr className="text-n-500">
                    <th className="px-3 py-2 text-left font-medium">时间</th>
                    <th className="px-2 py-2 text-left font-medium">学生</th>
                    <th className="px-2 py-2 text-center font-medium">得分</th>
                    <th className="px-2 py-2 text-left font-medium">照片</th>
                    <th className="px-2 py-2 text-left font-medium">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {scans.map(s => (
                    <tr key={s.id} className="border-t border-n-100 hover:bg-n-50">
                      <td className="px-3 py-2 text-n-600 font-mono text-[11.5px]">{s.created_at}</td>
                      <td className="px-2 py-2 text-n-900">{s.student_name || <span className="text-n-400">—</span>}</td>
                      <td className="px-2 py-2 text-center">
                        {s.total > 0 ? (
                          <span className="inline-flex items-center gap-1">
                            <span className={`font-bold ${s.score === s.total ? 'text-success' : s.score >= s.total * 0.6 ? 'text-warning' : 'text-danger'}`}>
                              {s.score}/{s.total}
                            </span>
                          </span>
                        ) : <span className="text-n-400">—</span>}
                      </td>
                      <td className="px-2 py-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <a href={s.photo_path} target="_blank" rel="noreferrer">
                          <img src={s.photo_path} alt="photo" className="w-12 h-12 object-cover rounded border border-n-200" />
                        </a>
                      </td>
                      <td className="px-2 py-2 text-[11.5px]">
                        {s.status === 'done'
                          ? <span className="inline-flex items-center gap-1 text-success"><CheckCircle size={11} /> 成功</span>
                          : <span className="inline-flex items-center gap-1 text-danger"><XCircle size={11} /> 失败</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
