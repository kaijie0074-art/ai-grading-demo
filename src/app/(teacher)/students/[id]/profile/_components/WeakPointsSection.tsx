'use client'

/**
 * 画像页中段分析区块：薄弱知识点 + 高频错因、错题掌握状态、学习优势 + 下一阶段路径。
 * 纯展示组件，数据通过 props 传入。
 */

import { AlertTriangle, Check, Award } from 'lucide-react'
import { ErrorTagChip, KnowledgeBar } from '@/components/ui'
import type { ProfileData } from './shared'
import { MasteryStat } from './shared'

interface WeakPointsSectionProps {
  data: ProfileData
}

export function WeakPointsSection({ data }: WeakPointsSectionProps) {
  const wpList = data.enhancedWeakPoints?.length ? data.enhancedWeakPoints : data.weakPoints

  return (
    <>
      {/* 双列：薄弱知识点 + 高频错因 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card">
          <header className="px-5 h-12 border-b border-n-200 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold text-n-900">薄弱知识点</h2>
            <span className="text-[11.5px] text-n-500">{wpList.length} 个</span>
          </header>
          <div className="p-5">
            {wpList.length === 0 ? (
              <p className="text-n-400 text-center py-6 text-[13px]">暂无明显薄弱知识点</p>
            ) : (
              <div className="space-y-4">
                {wpList.slice(0, 8).map((wp, i) => (
                  <div key={i}>
                    <KnowledgeBar
                      name={wp.knowledge_point}
                      level={wp.accuracy}
                      attempts={wp.total_count}
                    />
                    {wp.priority ? (
                      <div className="mt-1.5 inline-flex items-center gap-1">
                        <span className={`chip ${
                          wp.priority === 'high' ? 'bg-danger-soft text-danger' :
                          wp.priority === 'medium' ? 'bg-warning-soft text-warning' :
                          'bg-n-100 text-n-600'
                        }`}>
                          {wp.priority === 'high' ? '高优先' : wp.priority === 'medium' ? '中优先' : '低优先'}
                        </span>
                        <span className="text-[11px] text-n-400">错 {wp.wrong_count} 次 / 共 {wp.total_count} 次</span>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="card">
          <header className="px-5 h-12 border-b border-n-200 flex items-center">
            <h2 className="text-[14px] font-semibold text-n-900">高频错因</h2>
          </header>
          <div className="p-5">
            {!data.topErrorReasons?.length ? (
              <p className="text-n-400 text-center py-6 text-[13px]">尚未标注错因</p>
            ) : (
              <div className="space-y-3">
                {data.topErrorReasons.map((er, i) => {
                  const maxCount = Math.max(...data.topErrorReasons.map(x => x.count))
                  const pct = maxCount > 0 ? (er.count / maxCount) * 100 : 0
                  return (
                    <div key={i}>
                      <div className="flex items-center justify-between mb-1">
                        <ErrorTagChip>{er.reason}</ErrorTagChip>
                        <span className="text-[12px] font-mono tabular text-n-700">×{er.count}</span>
                      </div>
                      <div className="h-1.5 bg-n-100 rounded-full overflow-hidden">
                        <div className="h-full bg-danger rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {data.recurringErrors.length > 0 ? (
              <div className="mt-5 pt-5 border-t border-n-200">
                <h3 className="text-[12.5px] font-semibold text-n-700 mb-2 inline-flex items-center gap-1.5">
                  <AlertTriangle size={12} className="text-warning" /> 反复出错知识点
                </h3>
                <ul className="space-y-2">
                  {data.recurringErrors.map((re, i) => (
                    <li key={i} className="text-[12.5px] text-n-700 flex items-center justify-between">
                      <span className="truncate">
                        <span className="text-n-900">{re.knowledge_point}</span>
                        <span className="text-n-500"> · {re.detail}</span>
                      </span>
                      <span className="font-mono tabular text-warning ml-2 shrink-0">×{re.error_count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {/* 错题掌握状态 */}
      <section className="card">
        <header className="px-5 h-12 border-b border-n-200 flex items-center">
          <h2 className="text-[14px] font-semibold text-n-900">错题掌握状态</h2>
        </header>
        <div className="p-5 grid grid-cols-3 lg:grid-cols-6 gap-3">
          <MasteryStat label="待查看" value={data.masteryStatusStats.pending} tone="neutral" />
          <MasteryStat label="已查看" value={data.masteryStatusStats.viewed} tone="info" />
          <MasteryStat label="练习中" value={data.masteryStatusStats.practicing} tone="warning" />
          <MasteryStat label="已掌握" value={data.masteryStatusStats.mastered} tone="success" />
          <MasteryStat label="仍需巩固" value={data.masteryStatusStats.needsReinforcement} tone="danger" />
          <MasteryStat label="反复出错" value={data.masteryStatusStats.recurring} tone="warning" />
        </div>
      </section>

      {/* 优势 + 下一步路径 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="card">
          <header className="px-5 h-12 border-b border-n-200 flex items-center">
            <h2 className="text-[14px] font-semibold text-n-900 inline-flex items-center gap-1.5">
              <Award size={13} className="text-success" /> 学习优势
            </h2>
          </header>
          <div className="p-5">
            {!data.strengths.length || (data.strengths.length === 1 && data.strengths[0].includes('暂不生成')) ? (
              <p className="text-n-400 text-center py-6 text-[13px]">数据较少，暂不生成优势判断</p>
            ) : (
              <ul className="space-y-2">
                {data.strengths.map((str, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] text-n-800">
                    <Check size={13} className="text-success shrink-0 mt-1" strokeWidth={2.5} />
                    <span>{str}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card">
          <header className="px-5 h-12 border-b border-n-200 flex items-center">
            <h2 className="text-[14px] font-semibold text-n-900">下一阶段学习路径</h2>
          </header>
          <div className="p-5">
            {!data.nextStagePath.length ? (
              <p className="text-n-400 text-center py-6 text-[13px]">暂无建议路径</p>
            ) : (
              <ol className="space-y-2.5">
                {data.nextStagePath.map((path, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-[13px] text-n-800">
                    <span className="w-5 h-5 rounded-full bg-teacher-soft text-teacher-fg text-[11px] font-semibold flex items-center justify-center shrink-0 mt-0.5 font-mono tabular">{i + 1}</span>
                    <span className="leading-relaxed">{path}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
