'use client'

import { useState, useEffect, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { Avatar } from '@/components/ui'
import { useApi } from '@/hooks/useApi'

interface StudentInfo {
  id: number
  name: string
  class_name: string | null
}

interface Overview {
  totalHomeworks: number
  avgAccuracy: number
  totalQuestions: number
  totalWrong: number
  totalCorrect: number
  practiceCompletion: number
  reviewCompletion: number
}

interface AccuracyPoint {
  date: string
  rate: number
}

interface WeakPoint {
  knowledge_point: string
  wrong_count: number
  total_count: number
  accuracy: number
  priority?: string
}

interface WrongQuestion {
  answer_id: number
  question_text: string
  question_type: string
  student_answer: string
  standard_answer: string
  knowledge_point: string
  homework_title: string
  submitted_at: string
}

interface PracticeStats {
  total: number
  completed: number
  avgCorrectRate: number
}

interface ReviewStats {
  total: number
  completed: number
}

interface LearningStatus {
  status: string
  label: string
}

interface RecurringError {
  knowledge_point: string
  error_count: number
  detail: string
}

interface MasteryStatusStats {
  pending: number
  viewed: number
  practicing: number
  mastered: number
  needsReinforcement: number
  recurring: number
}

interface TopErrorReason {
  reason: string
  count: number
}

interface ProfileData {
  student: StudentInfo
  overview: Overview
  accuracyTrend: AccuracyPoint[]
  weakPoints: WeakPoint[]
  enhancedWeakPoints: WeakPoint[]
  wrongQuestions: WrongQuestion[]
  practiceStats: PracticeStats
  reviewStats: ReviewStats
  learningStatus: LearningStatus
  strengths: string[]
  recurringErrors: RecurringError[]
  topErrorReasons: TopErrorReason[]
  masteryStatusStats: MasteryStatusStats
  nextStagePath: string[]
}

export default function ParentStudentProfilePage() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-n-50"><div className="w-8 h-8 border-[3px] border-parent/30 border-t-parent rounded-full animate-spin"></div></div>}>
      <StudentProfileContent />
    </Suspense>
  )
}

function StudentProfileContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const classId = searchParams.get('classId')
  const studentName = searchParams.get('studentName')

  const [range, setRange] = useState('all')

  // Wave2-A2: 家长鉴权——优先从 localStorage parent_children 取 token，兜底 view_code
  const [auth, setAuth] = useState<{ token: string; viewCode: string } | null>(null)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('parent_children')
      const list = raw ? JSON.parse(raw) : []
      const me = Array.isArray(list)
        ? list.find((c: { classId: string; studentName: string; token?: string; viewCode?: string }) =>
            c.classId === classId && c.studentName === studentName)
        : null
      setAuth({
        token: me?.token || '',
        viewCode: me?.viewCode || localStorage.getItem('parent_view_code') || '',
      })
    } catch {
      setAuth({ token: '', viewCode: localStorage.getItem('parent_view_code') || '' })
    }
  }, [classId, studentName])

  useEffect(() => {
    if (!classId || !studentName) router.replace('/p')
  }, [classId, studentName, router])

  // 改调家长专属接口 /api/parent/student-profile（之前误调教师专用 /api/student-profile 必 401）
  const profileUrl = (() => {
    if (!auth || !classId || !studentName) return null
    if (auth.token) return `/api/parent/student-profile?token=${encodeURIComponent(auth.token)}&range=${range}`
    if (auth.viewCode) {
      return `/api/parent/student-profile?class_id=${classId}&student_name=${encodeURIComponent(studentName)}&view_code=${encodeURIComponent(auth.viewCode)}&range=${range}`
    }
    return null
  })()
  const { data, loading, error } = useApi<ProfileData>(profileUrl)

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'stable': return 'text-success bg-success-soft border-success/30'
      case 'normal': return 'text-info bg-info-soft border-parent/30'
      case 'needs_reinforcement': return 'text-danger bg-danger-soft border-danger/30'
      case 'fluctuating': return 'text-warning bg-warning-soft border-warning/30'
      default: return 'text-n-700 bg-n-50 border-n-200'
    }
  }

  const getStatusDescription = (status: string) => {
    switch (status) {
      case 'stable': return '孩子近期学习表现稳定，正确率保持在较高水平，值得鼓励！'
      case 'normal': return '学习状态正常，部分知识点还可以进一步提升。'
      case 'needs_reinforcement': return '有些知识点还需要多加练习，建议配合老师安排的练习。'
      case 'fluctuating': return '近期成绩有些波动，建议帮助孩子保持规律的学习节奏。'
      default: return '数据较少，需要更多作业记录来分析学习状态。'
    }
  }

  const getPriorityLabel = (priority: string) => {
    switch (priority) {
      case 'high': return '重点'
      case 'medium': return '关注'
      default: return ''
    }
  }

  const getAccuracyColor = (rate: number) => {
    if (rate >= 80) return 'text-success'
    if (rate >= 60) return 'text-warning'
    return 'text-danger'
  }

  if (!classId || !studentName) return null

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-n-50">
        <div className="w-8 h-8 border-[3px] border-parent/30 border-t-parent rounded-full animate-spin"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-n-50">
        <header className="bg-white border-b">
          <div className="max-w-lg mx-auto px-4 py-4 flex items-center justify-between">
            <h1 className="font-serif text-[20px] font-semibold text-n-900 leading-tight">学习画像</h1>
            <button
              onClick={() => router.back()}
              className="text-xs text-n-400 hover:text-n-600 px-2 py-1"
            >
              返回
            </button>
          </div>
        </header>
        <div className="max-w-lg mx-auto px-4 py-12 text-center">
          <p className="text-n-500">{error}</p>
        </div>
      </div>
    )
  }

  if (!data) return null

  return (
    <div className="min-h-screen bg-n-50">
      {/* Header */}
      <header className="bg-white border-b">
        <div className="max-w-lg mx-auto px-4 py-4 flex items-center gap-3">
          <Avatar name={data.student.name} size={44} className="!bg-parent-soft !text-parent-fg shrink-0" />
          <div className="flex-1 min-w-0">
            <h1 className="font-serif text-[20px] font-semibold text-n-900 leading-tight">{data.student.name}<span className="text-n-500 font-normal text-[14px] ml-2">· 学习画像</span></h1>
            <p className="text-[12px] text-n-500 mt-0.5">{data.student.class_name || ''}</p>
          </div>
          <button
            onClick={() => router.back()}
            className="text-[11.5px] text-n-400 hover:text-n-600 px-2 py-1 shrink-0"
          >
            返回
          </button>
        </div>
      </header>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-5">
        {/* 时间范围选择 */}
        <div className="flex gap-2">
          {[
            { key: '7d', label: '近7天' },
            { key: '30d', label: '近30天' },
            { key: 'all', label: '全部' },
          ].map(opt => (
            <button
              key={opt.key}
              onClick={() => setRange(opt.key)}
              className={`px-4 py-2 rounded-full text-sm font-medium transition ${
                range === opt.key
                  ? 'bg-parent text-white'
                  : 'bg-white text-n-600 border border-n-200 hover:bg-n-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* 学生信息卡片 + 学习状态 */}
        <div className={`rounded-2xl p-5 border-2 ${getStatusColor(data.learningStatus.status)}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-lg font-bold">{data.student.name}</p>
              <p className="text-sm mt-1 font-medium">{data.learningStatus.label}</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold">{data.overview.avgAccuracy}%</p>
              <p className="text-xs opacity-70">平均正确率</p>
            </div>
          </div>
          <p className="text-sm mt-3 opacity-80">{getStatusDescription(data.learningStatus.status)}</p>
        </div>

        {/* 数据总览 */}
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white rounded-xl border border-n-200 p-4 text-center">
            <p className={`text-2xl font-bold ${getAccuracyColor(data.overview.avgAccuracy)}`}>
              {data.overview.avgAccuracy}%
            </p>
            <p className="text-xs text-n-500 mt-0.5">平均正确率</p>
          </div>
          <div className="bg-white rounded-xl border border-n-200 p-4 text-center">
            <p className="text-2xl font-bold text-parent-fg">{data.overview.totalHomeworks}</p>
            <p className="text-xs text-n-500 mt-0.5">完成作业</p>
          </div>
          <div className="bg-white rounded-xl border border-n-200 p-4 text-center">
            <p className="text-2xl font-bold text-ai-fg">{data.overview.totalQuestions}</p>
            <p className="text-xs text-n-500 mt-0.5">答题总数</p>
          </div>
          <div className="bg-white rounded-xl border border-n-200 p-4 text-center">
            <p className="text-2xl font-bold text-danger">{data.overview.totalWrong}</p>
            <p className="text-xs text-n-500 mt-0.5">错题数</p>
          </div>
        </div>

        {/* 学习优势 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-success rounded-full inline-block"></span>
            学习优势
          </h2>
          <div className="bg-white rounded-xl border border-n-200 p-4">
            {data.strengths.length === 0 || (data.strengths.length === 1 && data.strengths[0].includes('暂不生成')) ? (
              <p className="text-n-400 text-sm text-center py-3">数据较少，暂不生成优势判断</p>
            ) : (
              <div className="space-y-2">
                {data.strengths.map((s, idx) => (
                  <div key={idx} className="flex items-center gap-2 p-2 bg-success-soft rounded-lg">
                    <span className="text-success">&#10003;</span>
                    <p className="text-sm text-n-800">{s}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 薄弱知识点 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-danger rounded-full inline-block"></span>
            需要加强的知识点
          </h2>
          <div className="bg-white rounded-xl border border-n-200 p-4">
            {(data.enhancedWeakPoints || data.weakPoints).length === 0 ? (
              <p className="text-n-400 text-sm text-center py-4">暂无明显薄弱知识点，继续保持！</p>
            ) : (
              <div className="space-y-3">
                {(data.enhancedWeakPoints || data.weakPoints).slice(0, 5).map((wp, idx) => (
                  <div key={idx} className="flex items-center justify-between p-3 bg-danger-soft rounded-lg">
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-n-800">{wp.knowledge_point}</p>
                        {wp.priority && wp.priority !== 'low' && (
                          <span className="text-xs px-2 py-0.5 bg-warning-soft text-warning rounded-full">
                            {getPriorityLabel(wp.priority)}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-n-500 mt-0.5">
                        错误 {wp.wrong_count} 次 / 共 {wp.total_count} 次
                      </p>
                    </div>
                    <span className={`text-sm font-bold ${getAccuracyColor(wp.accuracy)}`}>
                      {wp.accuracy}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 反复出错提醒 */}
        {data.recurringErrors.length > 0 && (
          <section>
            <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
              <span className="w-1 h-4 bg-warning rounded-full inline-block"></span>
              需要特别关注
            </h2>
            <div className="bg-white rounded-xl border border-n-200 p-4">
              <div className="space-y-3">
                {data.recurringErrors.map((re, idx) => (
                  <div key={idx} className="p-3 bg-warning-soft rounded-lg border border-warning/30">
                    <p className="text-sm font-medium text-n-800">{re.knowledge_point}</p>
                    <p className="text-xs text-n-500 mt-1">这个知识点已经错了很多次，建议多做一些相关练习。</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* 常见问题类型 */}
        {data.topErrorReasons && data.topErrorReasons.length > 0 && (
          <section>
            <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
              <span className="w-1 h-4 bg-parent rounded-full inline-block"></span>
              常见问题类型
            </h2>
            <div className="bg-white rounded-xl border border-n-200 p-4">
              <div className="space-y-2">
                {data.topErrorReasons.map((er, idx) => {
                  // 为家长提供友好的描述
                  const friendlyDescriptions: Record<string, string> = {
                    '概念不清': '基础概念还需要加强理解',
                    '方法不会': '解题方法还需要多练习',
                    '审题失误': '读题时需要更加仔细',
                    '计算错误': '计算过程需要更加细心',
                    '记忆不牢': '知识点记忆需要巩固',
                    '迁移失败': '灵活运用能力需要提升',
                    '粗心习惯': '做题时需要更加专注',
                    '表达不规范': '答题格式需要规范',
                  }
                  return (
                    <div key={idx} className="flex items-center justify-between p-2 bg-n-100 rounded-lg">
                      <p className="text-sm text-n-800">{friendlyDescriptions[er.reason] || er.reason}</p>
                      <span className="text-xs text-n-600 font-medium">{er.count}次</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        )}

        {/* 正确率趋势 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-parent rounded-full inline-block"></span>
            正确率趋势
          </h2>
          <div className="bg-white rounded-xl border border-n-200 p-4">
            {data.accuracyTrend.length === 0 ? (
              <p className="text-n-400 text-sm text-center py-4">暂无数据</p>
            ) : (
              <div className="space-y-2">
                {data.accuracyTrend.map((point, idx) => (
                  <div key={idx} className="flex items-center gap-3">
                    <span className="text-xs text-n-500 w-16">{point.date.slice(5)}</span>
                    <div className="flex-1 bg-n-100 rounded-full h-4 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          point.rate >= 80 ? 'bg-success' : point.rate >= 60 ? 'bg-warning' : 'bg-danger'
                        }`}
                        style={{ width: `${point.rate}%` }}
                      />
                    </div>
                    <span className={`text-sm font-medium w-12 text-right ${getAccuracyColor(point.rate)}`}>
                      {point.rate}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* 错题概览 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-warning rounded-full inline-block"></span>
            错题概览
          </h2>
          <div className="bg-white rounded-xl border border-n-200 p-4">
            {data.wrongQuestions.length === 0 ? (
              <p className="text-n-400 text-sm text-center py-4">暂无错题记录</p>
            ) : (
              <div className="space-y-3">
                {data.wrongQuestions.slice(0, 5).map((wq, idx) => (
                  <div key={idx} className="p-3 bg-warning-soft rounded-lg">
                    <div className="flex items-start justify-between mb-1">
                      <span className="text-xs text-warning font-medium px-2 py-0.5 bg-warning-soft rounded">
                        {wq.question_type === 'choice' ? '选择题' : '填空题'}
                      </span>
                      {wq.knowledge_point && (
                        <span className="text-xs text-n-500">{wq.knowledge_point}</span>
                      )}
                    </div>
                    <p className="text-sm text-n-800 mt-1 line-clamp-2">
                      {(wq.question_text || '')
                        .replace(/!\[[^\]]*\]\([^)]+\)/g, '[图]')
                        .replace(/\[图片\d+\]/g, '[图]')
                        .replace(/\[公式\d*\]/g, '[公式]')}
                    </p>
                    <div className="flex gap-4 mt-2 text-xs">
                      <span className="text-danger">我的答案: {wq.student_answer}</span>
                      <span className="text-success">正确答案: {wq.standard_answer}</span>
                    </div>
                  </div>
                ))}
                {data.wrongQuestions.length > 5 && (
                  <p className="text-xs text-n-400 text-center">
                    还有 {data.wrongQuestions.length - 5} 道错题...
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 练习与复习完成情况 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-ai rounded-full inline-block"></span>
            练习与复习
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white rounded-xl border border-n-200 p-4 text-center">
              <p className="text-2xl font-bold text-ai-fg">{data.overview.practiceCompletion}%</p>
              <p className="text-xs text-n-500 mt-0.5">练习完成率</p>
              <p className="text-xs text-n-400 mt-1">
                {data.practiceStats.completed}/{data.practiceStats.total} 道
              </p>
            </div>
            <div className="bg-white rounded-xl border border-n-200 p-4 text-center">
              <p className="text-2xl font-bold text-parent">{data.overview.reviewCompletion}%</p>
              <p className="text-xs text-n-500 mt-0.5">复习完成率</p>
              <p className="text-xs text-n-400 mt-1">
                {data.reviewStats.completed}/{data.reviewStats.total} 个
              </p>
            </div>
          </div>
          {data.practiceStats.avgCorrectRate > 0 && (
            <div className="bg-white rounded-xl border border-n-200 p-4 mt-3 text-center">
              <p className={`text-lg font-bold ${getAccuracyColor(data.practiceStats.avgCorrectRate)}`}>
                {data.practiceStats.avgCorrectRate}%
              </p>
              <p className="text-xs text-n-500">练习平均正确率</p>
            </div>
          )}
        </section>

        {/* 错题掌握情况 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-parent rounded-full inline-block"></span>
            错题掌握情况
          </h2>
          <div className="bg-white rounded-xl border border-n-200 p-4">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-2 bg-n-50 rounded-lg">
                <p className="text-lg font-bold text-n-600">{data.masteryStatusStats.pending}</p>
                <p className="text-xs text-n-500">待学习</p>
              </div>
              <div className="p-2 bg-info-soft rounded-lg">
                <p className="text-lg font-bold text-parent-fg">{data.masteryStatusStats.viewed}</p>
                <p className="text-xs text-n-500">已学习</p>
              </div>
              <div className="p-2 bg-success-soft rounded-lg">
                <p className="text-lg font-bold text-success">{data.masteryStatusStats.mastered}</p>
                <p className="text-xs text-n-500">已掌握</p>
              </div>
            </div>
          </div>
        </section>

        {/* 下一步学习建议 */}
        <section>
          <h2 className="font-serif text-[15px] font-semibold text-n-900 mb-3 flex items-center gap-2">
            <span className="w-1 h-4 bg-parent rounded-full inline-block"></span>
            学习建议
          </h2>
          <div className="bg-white rounded-xl border border-n-200 p-4">
            <div className="space-y-3">
              {data.nextStagePath.map((path, idx) => (
                <div key={idx} className="flex items-start gap-3 p-2">
                  <span className="text-parent-fg font-bold text-sm">{idx + 1}.</span>
                  <p className="text-sm text-n-800">{path}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
