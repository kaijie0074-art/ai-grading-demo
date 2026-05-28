'use client'

import { useState, useEffect } from 'react'
import { useSearchParams } from 'next/navigation'
import { apiGet, ApiError } from '@/lib/api-client'

interface ParentReport {
  id: number
  student_name: string
  period: string
  ai_draft: string
  final_content: string
  status: string
  created_at: string
  source_data_json: string | null
}

export default function BatchPrintPage() {
  const searchParams = useSearchParams()
  const idsParam = searchParams.get('ids') || ''

  const [reports, setReports] = useState<ParentReport[]>([])
  const [loading, setLoading] = useState(true)
  const [errors, setErrors] = useState<string[]>([])

  useEffect(() => {
    if (!idsParam) {
      setLoading(false)
      return
    }

    const ids = idsParam.split(',').map(s => parseInt(s.trim())).filter(n => !isNaN(n))
    if (ids.length === 0) {
      setLoading(false)
      return
    }

    const fetchReports = async () => {
      const fetched: ParentReport[] = []
      const errs: string[] = []

      for (const id of ids) {
        try {
          fetched.push(await apiGet<ParentReport>(`/api/parent-reports/${id}`))
        } catch (err) {
          if (err instanceof ApiError) {
            errs.push(`报告 #${id} 不存在或已删除`)
          } else {
            errs.push(`报告 #${id} 加载失败`)
          }
        }
      }

      setReports(fetched)
      setErrors(errs)
      setLoading(false)
    }

    fetchReports()
  }, [idsParam])

  const handlePrint = () => {
    window.print()
  }

  if (!idsParam) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4 text-center">
          <p className="text-n-500">未选择任何报告。请从列表页选择后批量打印。</p>
          <a href="/parent-reports" className="text-teacher-fg hover:text-info text-sm mt-4 inline-block">← 返回列表</a>
        </div>
      </main>
    )
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4 text-center">
          <div className="py-8 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-n-50 py-8">
      {/* 顶部操作栏 - 打印时隐藏 */}
      <div className="no-print max-w-4xl mx-auto px-4 mb-6">
        <a href="/parent-reports" className="text-teacher-fg hover:text-info text-sm font-medium">
          ← 返回列表
        </a>
        <div className="mt-2 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-n-900">批量打印家长周报</h1>
            <p className="text-n-600 mt-1">共 {reports.length} 份周报</p>
          </div>
          <button onClick={handlePrint}
            className="px-5 py-2.5 bg-teacher text-white rounded-lg hover:opacity-90 text-sm font-medium">
            导出 PDF
          </button>
        </div>
      </div>

      {/* 错误提示 */}
      {errors.length > 0 && (
        <div className="no-print max-w-4xl mx-auto px-4 mb-4">
          <div className="bg-warning-soft border border-warning/30 rounded-md p-4">
            {errors.map((e, i) => <p key={i} className="text-warning text-sm">{e}</p>)}
          </div>
        </div>
      )}

      {/* 周报列表 - 每份独占一页 */}
      <div className="max-w-4xl mx-auto px-4">
        {reports.map((report, index) => {
          let sourceData: Record<string, unknown> | null = null
          if (report.source_data_json) {
            try { sourceData = JSON.parse(report.source_data_json) } catch { /* ignore */ }
          }
          const displayContent = report.final_content || report.ai_draft || '暂无内容'

          return (
            <div key={report.id} className={`print-a4 bg-white rounded-lg border border-n-200 p-8 mb-6 ${index < reports.length - 1 ? 'print-page-break' : ''}`}>
              <div className="text-center mb-6 border-b pb-4">
                <h2 className="text-xl font-bold text-n-900">家长周报</h2>
                <p className="text-sm text-n-500 mt-1">{report.period}</p>
              </div>

              <div className="mb-4 text-sm text-n-600">
                <p><strong>学生姓名：</strong>{report.student_name}</p>
                <p><strong>生成时间：</strong>{new Date(report.created_at).toLocaleString('zh-CN')}</p>
              </div>

              {sourceData && typeof sourceData === 'object' && (sourceData.summary || sourceData.fullText) ? (
                <div className="space-y-4">
                  {typeof sourceData.summary === 'string' && sourceData.summary && (
                    <div>
                      <h3 className="font-bold text-n-800 mb-1">本次作业完成情况</h3>
                      <p className="text-n-700 leading-relaxed">{sourceData.summary}</p>
                    </div>
                  )}
                  {typeof sourceData.progress === 'string' && sourceData.progress && (
                    <div>
                      <h3 className="font-bold text-n-800 mb-1">孩子的主要表现</h3>
                      <p className="text-n-700 leading-relaxed">{sourceData.progress}</p>
                    </div>
                  )}
                  {typeof sourceData.problems === 'string' && sourceData.problems && (
                    <div>
                      <h3 className="font-bold text-n-800 mb-1">暴露出的主要问题</h3>
                      <p className="text-n-700 leading-relaxed">{sourceData.problems}</p>
                    </div>
                  )}
                  {typeof sourceData.actions === 'string' && sourceData.actions && (
                    <div>
                      <h3 className="font-bold text-n-800 mb-1">后续训练建议</h3>
                      <p className="text-n-700 leading-relaxed">{sourceData.actions}</p>
                    </div>
                  )}
                  {typeof sourceData.parentSuggestion === 'string' && sourceData.parentSuggestion && (
                    <div>
                      <h3 className="font-bold text-n-800 mb-1">家长配合建议</h3>
                      <p className="text-n-700 leading-relaxed">{sourceData.parentSuggestion}</p>
                    </div>
                  )}
                  {/* fullText fallback */}
                  {!sourceData.summary && !sourceData.progress && !sourceData.problems && typeof sourceData.fullText === 'string' && (
                    <div className="text-n-700 whitespace-pre-wrap leading-relaxed">{sourceData.fullText}</div>
                  )}
                </div>
              ) : (
                <div className="text-n-800 whitespace-pre-wrap leading-relaxed">{displayContent}</div>
              )}
            </div>
          )
        })}
      </div>
    </main>
  )
}
