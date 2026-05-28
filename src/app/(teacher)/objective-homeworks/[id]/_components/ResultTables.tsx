'use client'

/**
 * 客观题作业详情页的纯展示型统计表格区块：
 * 学生提交结果、未提交学生、每题统计、高频错题排行、薄弱知识点统计、题目列表。
 * 全部为展示型组件——数据与回调经 props 传入，不持有共享 state。
 */

import { QuestionText } from '@/components/ui'
import { parsedOptions, scoreColor } from './shared'
import type {
  HomeworkDetail,
  ResultsData,
  StudentSubmission,
} from './shared'

export function SubmissionsTable({
  students,
  selectedStudent,
  onToggleStudent,
}: {
  students: StudentSubmission[]
  selectedStudent: number | null
  onToggleStudent: (id: number) => void
}) {
  return (
    <div className="bg-white rounded-lg border border-n-200 p-6">
      <h2 className="text-lg font-bold mb-4">学生提交结果（{students.length} 人）</h2>
      {students.length === 0 ? (
        <p className="text-n-500">暂无提交</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-n-50">
              <tr>
                <th className="px-3 py-2 text-left font-medium text-n-700">学生姓名</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">总分</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">满分</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">正确</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">错误</th>
                <th className="px-3 py-2 text-left font-medium text-n-700">提交时间</th>
                <th className="px-3 py-2 text-center font-medium text-n-700">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-n-200">
              {students.map(s => (
                <tr key={s.id} className="hover:bg-n-50">
                  <td className="px-3 py-2 font-medium">{s.student_name}</td>
                  <td className={`px-3 py-2 text-center font-bold ${scoreColor(s.max_score > 0 ? s.total_score / s.max_score : 0)}`}>
                    {s.total_score}
                  </td>
                  <td className="px-3 py-2 text-center text-n-600">{s.max_score}</td>
                  <td className="px-3 py-2 text-center text-success">{s.correct_count}</td>
                  <td className="px-3 py-2 text-center text-danger">{(s.total_count as number) - (s.correct_count as number)}</td>
                  <td className="px-3 py-2 text-n-500">{s.submitted_at?.slice(0, 16)}</td>
                  <td className="px-3 py-2 text-center">
                    <button
                      onClick={() => onToggleStudent(s.id)}
                      className="text-teacher-fg hover:underline"
                    >
                      {selectedStudent === s.id ? '收起' : '详情'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function UnsubmittedStudents({ students }: { students: { name: string }[] }) {
  return (
    <div className="bg-white rounded-lg border border-n-200 p-6">
      <h2 className="text-lg font-bold mb-3 text-warning">未提交学生（{students.length} 人）</h2>
      <div className="flex flex-wrap gap-2">
        {students.map((s: { name: string }, i: number) => (
          <span key={i} className="px-3 py-1.5 bg-warning-soft text-warning rounded-lg text-sm">{s.name}</span>
        ))}
      </div>
    </div>
  )
}

export function PerQuestionTable({ perQuestion }: { perQuestion: ResultsData['perQuestion'] }) {
  return (
    <div className="bg-white rounded-lg border border-n-200 p-6">
      <h2 className="text-lg font-bold mb-4">每题统计</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-n-50">
            <tr>
              <th className="px-3 py-2 text-left font-medium text-n-700">题号</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">题型</th>
              <th className="px-3 py-2 text-left font-medium text-n-700">知识点</th>
              <th className="px-3 py-2 text-left font-medium text-n-700">标准答案</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">答对</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">答错</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">正确率</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">错误率</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-n-200">
            {perQuestion.map((q, i) => (
              <tr key={q.id} className="hover:bg-n-50">
                <td className="px-3 py-2 font-medium">#{i + 1}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`text-xs px-2 py-0.5 rounded ${q.question_type === 'choice' ? 'bg-ai-soft text-ai-fg' : 'bg-warning-soft text-warning'}`}>
                    {q.question_type === 'choice' ? '选择题' : '填空题'}
                  </span>
                </td>
                <td className="px-3 py-2 text-n-600">{q.knowledge_point || '未分类'}</td>
                <td className="px-3 py-2 text-success">{q.standard_answer}</td>
                <td className="px-3 py-2 text-center text-success">{q.correct_count}</td>
                <td className="px-3 py-2 text-center text-danger">{q.wrong_count}</td>
                <td className="px-3 py-2 text-center">
                  <div className="flex items-center gap-2 justify-center">
                    <div className="w-20 h-1 bg-n-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${q.accuracy >= 80 ? 'bg-success' : q.accuracy >= 60 ? 'bg-warning' : 'bg-danger'}`} style={{ width: `${Math.max(0, Math.min(100, q.accuracy))}%` }} />
                    </div>
                    <span className="text-xs font-mono tabular w-10 text-right">{q.accuracy}%</span>
                  </div>
                </td>
                <td className="px-3 py-2 text-center">
                  <span className="text-xs font-mono tabular text-danger">{q.total > 0 ? (Math.round(100 * (q.wrong_count as number) / (q.total as number) * 10) / 10) : 0}%</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function TopWrongQuestions({ topWrongQuestions }: { topWrongQuestions: ResultsData['topWrongQuestions'] }) {
  return (
    <div className="bg-white rounded-lg border border-n-200 p-6">
      <h2 className="text-lg font-bold mb-4">高频错题排行</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-n-50">
            <tr>
              <th className="px-3 py-2 text-left font-medium text-n-700">排名</th>
              <th className="px-3 py-2 text-left font-medium text-n-700">题号</th>
              <th className="px-3 py-2 text-left font-medium text-n-700">题目摘要</th>
              <th className="px-3 py-2 text-left font-medium text-n-700">知识点</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">错误人数</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">错误率</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-n-200">
            {topWrongQuestions.map((q, i) => (
              <tr key={q.id} className="hover:bg-n-50">
                <td className="px-3 py-2">
                  <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-semibold font-mono tabular ${i === 0 ? 'bg-danger text-white' : i === 1 ? 'bg-warning text-white' : i === 2 ? 'bg-warning/70 text-white' : 'bg-n-200 text-n-700'}`}>
                    {i + 1}
                  </span>
                </td>
                <td className="px-3 py-2 font-medium font-mono tabular">#{(q.order_index as number) + 1}</td>
                <td className="px-3 py-2 max-w-xs truncate" title={String(q.question_text || '')}>
                  {String(q.question_text || '')
                    .replace(/!\[[^\]]*\]\([^)]+\)/g, '[图]')
                    .replace(/\[图片\d+\]/g, '[图]')
                    .replace(/\[公式\d*\]/g, '[公式]')}
                </td>
                <td className="px-3 py-2 text-n-600">{q.knowledge_point || '未分类'}</td>
                <td className="px-3 py-2 text-center text-danger font-bold font-mono tabular">{q.wrong_count}</td>
                <td className="px-3 py-2 text-center">
                  <div className="flex items-center gap-2 justify-center">
                    <div className="w-20 h-1 bg-n-100 rounded-full overflow-hidden">
                      <div className="h-full bg-danger rounded-full" style={{ width: `${Math.max(0, Math.min(100, q.wrong_rate as number))}%` }} />
                    </div>
                    <span className="text-xs font-mono tabular w-10 text-right">{q.wrong_rate}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function WeakKnowledgePoints({ weakKnowledgePoints }: { weakKnowledgePoints: ResultsData['weakKnowledgePoints'] }) {
  return (
    <div className="bg-white rounded-lg border border-n-200 p-6">
      <h2 className="text-lg font-bold mb-4">薄弱知识点统计</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-n-50">
            <tr>
              <th className="px-3 py-2 text-left font-medium text-n-700">知识点</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">错误次数</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">涉及学生数</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">涉及题目数</th>
              <th className="px-3 py-2 text-center font-medium text-n-700">错误率</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-n-200">
            {weakKnowledgePoints.map((p, i) => (
              <tr key={i} className="hover:bg-n-50">
                <td className="px-3 py-2 font-medium">{p.knowledge_point}</td>
                <td className="px-3 py-2 text-right text-danger font-bold font-mono tabular">{p.wrong_count}</td>
                <td className="px-3 py-2 text-right font-mono tabular text-n-700">{p.student_count} 人</td>
                <td className="px-3 py-2 text-right font-mono tabular text-n-700">{p.question_count} 题</td>
                <td className="px-3 py-2">
                  <div className="flex items-center gap-2 justify-end">
                    <div className="w-20 h-1 bg-n-100 rounded-full overflow-hidden">
                      <div className="h-full bg-danger rounded-full" style={{ width: `${Math.max(0, Math.min(100, p.wrong_rate))}%` }} />
                    </div>
                    <span className="text-xs font-mono tabular w-10 text-right">{p.wrong_rate}%</span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function QuestionList({ questions }: { questions: HomeworkDetail['questions'] }) {
  return (
    <div className="bg-white rounded-lg border border-n-200 p-6">
      <h2 className="text-lg font-bold mb-4">题目列表</h2>
      <div className="space-y-4">
        {questions.map((q, i) => {
          const opts = parsedOptions(q.options)
          return (
            <div key={q.id} className="border rounded-lg p-4">
              <div className="flex items-start gap-2 mb-2">
                <span className="text-sm font-bold text-teacher-fg">#{i + 1}</span>
                <span className={`text-xs px-2 py-0.5 rounded ${q.question_type === 'choice' ? 'bg-ai-soft text-ai-fg' : 'bg-warning-soft text-warning'}`}>
                  {q.question_type === 'choice' ? '选择题' : '填空题'}
                </span>
                <span className="text-xs text-n-500">{q.score} 分</span>
                {q.knowledge_point && <span className="text-xs text-n-400">知识点：{q.knowledge_point}</span>}
              </div>
              <div className="text-n-800 mb-2">
                <QuestionText text={q.question_text} imgClassName="my-2 max-w-[280px] max-h-[200px] rounded border border-n-200 block object-contain" />
              </div>
              {q.question_type === 'choice' && (
                <div className="grid grid-cols-2 gap-1 mb-2 ml-4">
                  {opts.map((opt, oi) => (
                    <span key={oi} className="text-sm text-n-600">
                      <QuestionText text={opt} imgClassName="my-1 max-w-[200px] max-h-[120px] rounded border border-n-200 inline-block object-contain" />
                    </span>
                  ))}
                </div>
              )}
              <div className="text-sm">
                <span className="text-success font-medium">答案：{q.standard_answer}</span>
                {q.acceptable_answers && (
                  <span className="text-n-500 ml-2">（可接受：{q.acceptable_answers}）</span>
                )}
              </div>
              {q.explanation && <p className="text-sm text-n-500 mt-1">解析：{q.explanation}</p>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
