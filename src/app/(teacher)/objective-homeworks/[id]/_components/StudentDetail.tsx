'use client'

/**
 * 学生个人答题详情区块：答题明细表 + 教师复核表单 + 错题复习包。
 * 这部分与详情页的复核 / 复习包 state 高度耦合，故所有 state 与回调经 props 注入，
 * 组件本身不持有共享 state。
 */

import { QuestionText } from '@/components/ui'
import type { AnswerDetail, ReviewForm, ReviewPackage, StudentSubmission } from './shared'

/** 渲染单个复习包内容（空态时给出生成按钮）。 */
export function renderReviewPackage(
  pkg: ReviewPackage | null,
  packageLoading: Record<number, boolean>,
  onGeneratePackage: (answerId: number) => void,
  answerId?: number,
) {
  if (!pkg) {
    return (
      <div className="text-center py-4">
        <p className="text-n-500 text-sm mb-3">暂无复习包</p>
        {answerId !== undefined && (
          <button
            onClick={() => onGeneratePackage(answerId)}
            disabled={packageLoading[answerId]}
            className="px-4 py-2 bg-ai text-white rounded text-sm hover:opacity-90 disabled:opacity-50"
          >
            {packageLoading[answerId] ? 'AI 生成中...' : 'AI 生成复习包'}
          </button>
        )}
      </div>
    )
  }
  let sameType: string[] = [], variant: string[] = [], retest: Record<string, unknown> = {}
  try { sameType = JSON.parse(pkg.same_type_questions) } catch {}
  try { variant = JSON.parse(pkg.variant_questions) } catch {}
  try { retest = JSON.parse(pkg.retest_question) } catch {}
  return (
    <div className="space-y-3 text-sm">
      {pkg.correction_task && (
        <div>
          <span className="font-medium text-n-700">纠错任务：</span>
          <p className="text-n-600 mt-1">{pkg.correction_task}</p>
        </div>
      )}
      {sameType.length > 0 && (
        <div>
          <span className="font-medium text-n-700">同类型题：</span>
          <ul className="list-disc ml-5 mt-1 text-n-600">
            {sameType.map((q: string, i: number) => <li key={i}>{q}</li>)}
          </ul>
        </div>
      )}
      {variant.length > 0 && (
        <div>
          <span className="font-medium text-n-700">变式题：</span>
          <ul className="list-disc ml-5 mt-1 text-n-600">
            {variant.map((q: string, i: number) => <li key={i}>{q}</li>)}
          </ul>
        </div>
      )}
      {retest && Object.keys(retest).length > 0 && (
        <div>
          <span className="font-medium text-n-700">复测题：</span>
          <p className="text-n-600 mt-1">{(retest as Record<string, string>).question || JSON.stringify(retest)}</p>
          {(retest as Record<string, string>).answer && (
            <p className="text-success mt-1">答案：{(retest as Record<string, string>).answer}</p>
          )}
        </div>
      )}
      {pkg.teacher_usage_note && (
        <div>
          <span className="font-medium text-n-700">使用建议：</span>
          <p className="text-n-600 mt-1">{pkg.teacher_usage_note}</p>
        </div>
      )}
    </div>
  )
}

export function StudentDetail({
  student,
  reviewForms,
  reviewSaving,
  reviewPackages,
  packageLoading,
  expandedPackage,
  onClose,
  onInitReviewForm,
  onLoadPackage,
  onGeneratePackage,
  onSetReviewForms,
  onReviewSave,
  onSetExpandedPackage,
}: {
  student: StudentSubmission
  reviewForms: Record<number, ReviewForm>
  reviewSaving: Record<number, boolean>
  reviewPackages: Record<number, ReviewPackage | null>
  packageLoading: Record<number, boolean>
  expandedPackage: number | null
  onClose: () => void
  onInitReviewForm: (answer: AnswerDetail) => void
  onLoadPackage: (answerId: number) => void
  onGeneratePackage: (answerId: number) => void
  onSetReviewForms: React.Dispatch<React.SetStateAction<Record<number, ReviewForm>>>
  onReviewSave: (answerId: number) => void
  onSetExpandedPackage: React.Dispatch<React.SetStateAction<number | null>>
}) {
  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg border border-n-200 p-6 border-l-4 border-teacher">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">{student.student_name} 的答题详情</h2>
          <button onClick={onClose} className="text-n-400 hover:text-n-600">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-n-50">
              <tr>
                <th className="px-3 py-2 text-left font-medium text-n-700 w-8">题号</th>
                <th className="px-3 py-2 text-left font-medium text-n-700">题目</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">学生答案</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">标准答案</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">结果</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">得分</th>
                <th className="px-3 py-2 text-left font-medium text-n-700">知识点</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-200">
              {student.details.map((d, di) => {
                const isWrong = !(d.teacher_is_correct !== null ? d.teacher_is_correct : d.is_correct)
                const isReviewed = d.review_status === 'reviewed'
                return (
                  <tr key={di} className={d.is_correct ? '' : 'bg-danger-soft'}>
                    <td className="px-3 py-2 text-n-400">{di + 1}</td>
                    <td className="px-3 py-2 max-w-md">
                      <QuestionText text={d.question_text} imgClassName="my-1 max-h-24 rounded border border-n-200 inline-block" />
                    </td>
                    <td className="px-3 py-2 text-center">
                      {d.student_answer || <span className="text-n-400">未作答</span>}
                    </td>
                    <td className="px-3 py-2 text-center text-success font-medium">{d.standard_answer}</td>
                    <td className="px-3 py-2 text-center">
                      {isReviewed ? (
                        d.teacher_is_correct ? <span className="text-success">✓ 已复核</span> : <span className="text-danger">✗ 已复核</span>
                      ) : d.is_correct ? <span className="text-success">✓</span> : <span className="text-danger">✗</span>}
                    </td>
                    <td className="px-3 py-2 text-center">
                      {isReviewed ? (
                        <span className={d.teacher_score !== null && d.teacher_score > 0 ? 'text-success' : 'text-danger'}>
                          {d.teacher_score ?? d.score}
                        </span>
                      ) : d.score}
                    </td>
                    <td className="px-3 py-2 text-n-500">{d.knowledge_point || '未分类'}</td>
                    <td className="px-3 py-2 text-center space-x-1">
                      <button
                        onClick={() => onInitReviewForm(d)}
                        className="text-xs px-2 py-1 bg-info-soft text-info rounded hover:bg-teacher-soft"
                      >
                        复核
                      </button>
                      {isWrong && (
                        <button
                          onClick={() => onLoadPackage(d.id)}
                          disabled={packageLoading[d.id]}
                          className="text-xs px-2 py-1 bg-ai-soft text-ai-fg rounded hover:opacity-80 disabled:opacity-50"
                        >
                          {packageLoading[d.id] ? '加载中...' : reviewPackages[d.id] !== undefined ? '查看复习包' : '复习包'}
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 复核表单 */}
      {Object.entries(reviewForms).map(([answerIdStr, form]) => {
        const answerId = parseInt(answerIdStr)
        const d = student.details.find(a => a.id === answerId)
        if (!d) return null
        return (
          <div key={answerId} className="bg-white rounded-lg border border-n-200 p-6 border-l-4 border-teacher/60">
            <div className="font-bold text-n-800 mb-3">
              复核：<QuestionText text={d.question_text} imgClassName="my-1 max-h-32 rounded border border-n-200 inline-block" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">判定结果</label>
                <div className="flex gap-2">
                  <button
                    onClick={() => onSetReviewForms(prev => ({ ...prev, [answerId]: { ...prev[answerId], teacher_is_correct: true } }))}
                    className={`px-3 py-1 rounded text-sm ${form.teacher_is_correct ? 'bg-success text-white' : 'bg-n-100 text-n-600 hover:bg-n-200'}`}
                  >
                    正确
                  </button>
                  <button
                    onClick={() => onSetReviewForms(prev => ({ ...prev, [answerId]: { ...prev[answerId], teacher_is_correct: false } }))}
                    className={`px-3 py-1 rounded text-sm ${!form.teacher_is_correct ? 'bg-danger text-white' : 'bg-n-100 text-n-600 hover:bg-n-200'}`}
                  >
                    错误
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">得分</label>
                <input
                  type="number"
                  value={form.teacher_score}
                  onChange={e => onSetReviewForms(prev => ({ ...prev, [answerId]: { ...prev[answerId], teacher_score: e.target.value } }))}
                  className="w-full border rounded px-3 py-1 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">备注</label>
                <input
                  type="text"
                  value={form.teacher_note}
                  onChange={e => onSetReviewForms(prev => ({ ...prev, [answerId]: { ...prev[answerId], teacher_note: e.target.value } }))}
                  className="w-full border rounded px-3 py-1 text-sm"
                  placeholder="可选"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => onReviewSave(answerId)}
                disabled={reviewSaving[answerId]}
                className="px-4 py-1.5 bg-teacher text-white rounded text-sm hover:bg-teacher-fg disabled:opacity-50"
              >
                {reviewSaving[answerId] ? '保存中...' : '保存复核'}
              </button>
              <button
                onClick={() => onSetReviewForms(prev => { const n = { ...prev }; delete n[answerId]; return n })}
                className="px-4 py-1.5 bg-n-100 text-n-600 rounded text-sm hover:bg-n-200"
              >
                取消
              </button>
            </div>
          </div>
        )
      })}

      {/* 复习包 */}
      {expandedPackage && reviewPackages[expandedPackage] !== undefined && (
        <div className="bg-white rounded-lg border border-n-200 p-6 border-l-4 border-ai/60">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-n-800">错题复习包</h3>
            <div className="flex gap-2">
              <button
                onClick={() => onGeneratePackage(expandedPackage)}
                disabled={packageLoading[expandedPackage]}
                className="px-3 py-1 bg-ai text-white rounded text-sm hover:opacity-90 disabled:opacity-50"
              >
                {packageLoading[expandedPackage] ? '生成中...' : 'AI 重新生成'}
              </button>
              <button
                onClick={() => onSetExpandedPackage(null)}
                className="text-n-400 hover:text-n-600"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>
          {renderReviewPackage(reviewPackages[expandedPackage], packageLoading, onGeneratePackage, expandedPackage)}
        </div>
      )}
    </div>
  )
}
