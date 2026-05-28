'use client'

import { useApi } from '@/hooks/useApi'
import PositiveMomentCard from './_components/PositiveMomentCard'
import FamilyMessagesCard from './_components/FamilyMessagesCard'

interface StudentDetail {
  id: number
  name: string
  class_id: number | null
  class_name: string | null
  created_at: string
}

interface GradingRecord {
  id: number
  question: string
  standard_answer: string
  student_answer: string
  is_correct: number
  score: string
  primary_error_tag: string
  confidence: number
  review_status: string
  created_at: string
  has_review_package?: number
}

interface ReviewPackage {
  id: number
  grading_record_id: number
  correction_task: string
  created_at: string
}

interface ParentReport {
  id: number
  student_name: string
  period: string
  status: string
  created_at: string
}

interface ErrorTagStat {
  tag: string
  count: number
}

interface StudentDetailResponse {
  student: StudentDetail | null
  records: GradingRecord[]
  reviewPackages: ReviewPackage[]
  reports: ParentReport[]
  errorTags: ErrorTagStat[]
}

export default function StudentDetailPage({ params }: { params: { id: string } }) {
  const { data, loading, error } = useApi<StudentDetailResponse>(`/api/students/${params.id}`)
  const student = data?.student ?? null
  const records = data?.records || []
  const reviewPackages = data?.reviewPackages || []
  const reports = data?.reports || []
  const errorTags = data?.errorTags || []

  if (loading) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <div className="py-12 text-center text-n-400 text-[13px] inline-flex items-center justify-center gap-2 w-full"><span className="w-3.5 h-3.5 border-2 border-n-200 border-t-teacher rounded-full animate-spin inline-block"></span> 加载中...</div>
        </div>
      </main>
    )
  }

  if (error) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <div className="bg-danger-soft border border-danger/30 rounded-md p-4">
            <p className="text-danger">{error}</p>
          </div>
          <div className="mt-4 text-center">
            <a href="/students" className="text-teacher-fg hover:text-info">返回学生列表</a>
          </div>
        </div>
      </main>
    )
  }

  if (!student) return null

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* 返回链接 */}
        <a href="/students" className="text-teacher-fg hover:text-info text-sm font-medium">
          &larr; 返回学生列表
        </a>

        {/* 标题 */}
        <div className="text-center mb-8 mt-4">
          <h1 className="text-3xl font-bold text-n-900 mb-2">{student.name}</h1>
          <p className="text-n-600">
            {student.class_name ? `班级：${student.class_name}` : '未分配班级'}
          </p>
          <a
            href={`/students/${params.id}/profile`}
            className="inline-block mt-3 px-6 py-2 bg-ai text-white text-sm font-medium rounded-md hover:opacity-90 transition"
          >
            查看学习面板
          </a>
        </div>

        {/* item 18: 发送正向时刻给家长 */}
        <PositiveMomentCard studentId={student.id} studentName={student.name} />

        {/* item 20: 家校留言会话 */}
        <FamilyMessagesCard studentId={student.id} />

        {/* 个人错因画像 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4">个人错因画像</h2>
          {errorTags.length === 0 ? (
            <p className="text-n-500 text-center py-4">暂无批改数据</p>
          ) : (
            <div className="flex flex-wrap gap-3">
              {errorTags.map((tag) => (
                <div key={tag.tag} className="flex items-center gap-2 px-4 py-2 bg-danger-soft border border-danger/30 rounded-lg">
                  <span className="text-sm font-medium text-n-800">{tag.tag}</span>
                  <span className="px-2 py-0.5 bg-danger text-white rounded-full text-xs font-mono tabular font-bold">{tag.count}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 批改记录 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4">批改记录 ({records.length})</h2>
          {records.length === 0 ? (
            <p className="text-n-500 text-center py-4">暂无批改记录</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-n-50">
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">时间</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">题目</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">正误</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">得分</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">错因</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">复核</th>
                  </tr>
                </thead>
                <tbody>
                  {records.map((r) => (
                    <tr key={r.id} className="border-t hover:bg-n-50">
                      <td className="px-4 py-3 text-sm text-n-600">
                        {new Date(r.created_at).toLocaleString('zh-CN')}
                      </td>
                      <td className="px-4 py-3 text-sm text-n-800 max-w-xs truncate">
                        {r.question.slice(0, 40)}{r.question.length > 40 ? '...' : ''}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className={r.is_correct ? 'text-success font-medium' : 'text-danger font-medium'}>
                          {r.is_correct ? '正确' : '错误'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-sm font-medium">{r.score}</td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-2 py-1 bg-danger-soft text-danger rounded-full text-xs">
                          {r.primary_error_tag}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        {r.review_status === 'pending' ? (
                          <span className="px-2 py-1 bg-warning-soft text-warning rounded-full text-xs">待复核</span>
                        ) : r.review_status === 'confirmed' ? (
                          <span className="px-2 py-1 bg-success-soft text-success rounded-full text-xs">已确认</span>
                        ) : (
                          <span className="px-2 py-1 bg-info-soft text-info rounded-full text-xs">已修改</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* 复习包 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4">错题复习包 ({reviewPackages.length})</h2>
          {reviewPackages.length === 0 ? (
            <p className="text-n-500 text-center py-4">暂无复习包</p>
          ) : (
            <div className="space-y-3">
              {reviewPackages.map((pkg) => (
                <div key={pkg.id} className="border rounded-lg p-4 flex items-center justify-between">
                  <div>
                    <span className="text-sm text-n-800">复习包 #{pkg.id}</span>
                    <span className="text-xs text-n-500 ml-3">
                      {new Date(pkg.created_at).toLocaleString('zh-CN')}
                    </span>
                  </div>
                  <a
                    href="/objective-homeworks"
                    className="text-teacher-fg hover:text-info text-sm font-medium"
                  >
                    在作业管理查看详情
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 家长周报 */}
        <div className="bg-white rounded-lg border border-n-200 p-6 mb-6">
          <h2 className="text-lg font-bold text-n-900 mb-4">家长周报 ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="text-n-500 text-center py-4">暂无周报</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-n-50">
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">报告周期</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">状态</th>
                    <th className="px-4 py-3 text-left text-sm font-medium text-n-700">创建时间</th>
                    <th className="px-4 py-3 text-center text-sm font-medium text-n-700">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr key={r.id} className="border-t hover:bg-n-50">
                      <td className="px-4 py-3 text-sm text-n-800">{r.period}</td>
                      <td className="px-4 py-3 text-center">
                        {r.status === 'finalized' ? (
                          <span className="px-2 py-1 bg-success-soft text-success rounded-full text-xs">已定稿</span>
                        ) : (
                          <span className="px-2 py-1 bg-warning-soft text-warning rounded-full text-xs">草稿</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-sm text-n-600">
                        {new Date(r.created_at).toLocaleString('zh-CN')}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <a
                          href={`/parent-reports/${r.id}`}
                          className="text-teacher-fg hover:text-info text-sm font-medium"
                        >
                          查看
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
