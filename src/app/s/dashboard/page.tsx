'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useSearchParams, useRouter } from 'next/navigation'
import {
  ArrowRight, BookOpenCheck, ListChecks, Repeat, ChevronRight,
  AlertCircle, Loader2, LogOut, Sparkles, Flame, Star,
} from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import { StatusChip } from '@/components/ui'
import { hasDraft } from '@/lib/draft'
import { useApi } from '@/hooks/useApi'

interface LearningData {
  student: { name: string; class_name: string; class_id: number }
  today_tasks: {
    pending_homework_count: number
    pending_practice_count: number
    pending_review_count: number
  }
  homeworks: {
    pending: { id: number; title: string; subject: string; question_count: number; deadline: string | null; status: string }[]
    completed: { id: number; title: string; subject: string; question_count: number; total_score: number; max_score: number; submitted_at: string }[]
    expired: { id: number; title: string; subject: string; question_count: number; deadline: string | null }[]
  }
  wrongbook_summary: {
    pending: number
    viewed: number
    practicing: number
    initial_mastery: number
    needs_reinforcement: number
  }
  today_reviews: { id: number; knowledge_point: string; task_type: string; title: string; due_date: string }[]
  knowledge_mastery: { knowledge_point: string; total: number; correct: number; rate: number; status: string }[]
}

function greetingByHour(): string {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 11) return '早上好'
  if (h < 13) return '中午好'
  if (h < 18) return '下午好'
  return '晚上好'
}

const slogans = [
  '保持好奇心，每天都有新收获',
  '坚持就是胜利，今天也要加油',
  '每做对一道题，都是进步的证明',
  '遇到错题不要怕，弄懂就是赚到',
  '一点点积累，会变成很大的进步',
]

function masteryLabel(s: string): { label: string; variant: 'success' | 'info' | 'warning' | 'danger' } {
  switch (s) {
    case 'mastered': return { label: '已掌握', variant: 'success' }
    case 'initial': return { label: '初步掌握', variant: 'info' }
    case 'needs_reinforcement': return { label: '需巩固', variant: 'warning' }
    default: return { label: '待加强', variant: 'danger' }
  }
}

export default function StudentDashboardPage() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const classId = searchParams.get('classId')
  const studentName = searchParams.get('studentName')

  const [activeTab, setActiveTab] = useState<'pending' | 'completed' | 'expired'>('pending')
  // 本地草稿存在状态（key 为 hwId）。初值 {} 避免 SSR/CSR mismatch。
  const [draftMap, setDraftMap] = useState<Record<number, boolean>>({})

  // 身份只信 student_session cookie；URL 上的 classId/studentName 仅用于本地草稿键、导航回跳和显示
  const learningCenterUrl = classId && studentName ? `/api/student/learning-center` : null
  const { data, loading } = useApi<LearningData>(learningCenterUrl)

  // item 14: 游戏化数据（连击 / 徽章数）
  const gamificationUrl = classId && studentName ? `/api/student/gamification` : null
  const { data: gamification } = useApi<{
    streak: { current: number; longest: number }
    badge_earned_count: number
  }>(gamificationUrl)

  useEffect(() => {
    if (!classId || !studentName) router.replace('/s')
  }, [classId, studentName, router])

  // 数据加载完后，遍历待完成作业，从 localStorage 判断是否存在本地草稿
  useEffect(() => {
    if (!data || !studentName) return
    const map: Record<number, boolean> = {}
    for (const hw of data.homeworks.pending) {
      map[hw.id] = hasDraft(hw.id, studentName)
    }
    setDraftMap(map)
  }, [data, studentName])

  if (!classId || !studentName) return null

  if (loading || !data) {
    return (
      <MobileFrame>
        <div className="flex-1 flex items-center justify-center pt-32 text-n-400 text-[13px] inline-flex gap-2">
          <Loader2 size={16} className="animate-spin text-student" /> 加载学习数据...
        </div>
      </MobileFrame>
    )
  }

  const { student, today_tasks, homeworks, wrongbook_summary, today_reviews, knowledge_mastery } = data
  const totalPending = today_tasks.pending_homework_count + today_tasks.pending_practice_count + today_tasks.pending_review_count

  const continueAction = (() => {
    if (homeworks.pending.length > 0) return { label: '去完成作业', target: `/s/homework/${homeworks.pending[0].id}` }
    if (today_reviews.length > 0) return { label: '开始今日复习', target: `/s/wrongbook?studentName=${encodeURIComponent(studentName)}` }
    if (today_tasks.pending_practice_count > 0) return { label: '继续错题练习', target: `/s/wrongbook?studentName=${encodeURIComponent(studentName)}&mastery=${encodeURIComponent('练习中')}` }
    const totalWrong = wrongbook_summary.pending + wrongbook_summary.viewed + wrongbook_summary.needs_reinforcement
    if (totalWrong > 0) return { label: '巩固错题', target: `/s/wrongbook?studentName=${encodeURIComponent(studentName)}` }
    return null
  })()

  const slogan = slogans[new Date().getDay() % slogans.length]

  // 错题掌握率：已掌握 / 总错题数
  const totalWrong = wrongbook_summary.pending + wrongbook_summary.viewed + wrongbook_summary.practicing + wrongbook_summary.initial_mastery + wrongbook_summary.needs_reinforcement
  const masteryRate = totalWrong > 0 ? Math.round((wrongbook_summary.initial_mastery / totalWrong) * 100) : 0
  // 圆环进度参数
  const RING_R = 28
  const RING_C = 2 * Math.PI * RING_R
  const ringDash = RING_C * (masteryRate / 100)

  return (
    <MobileFrame>
      <div className="pb-8">
        {/* Hero：左侧文字 + 右侧圆形进度 */}
        <div className="relative bg-gradient-to-br from-student to-student-fg text-white px-5 pt-3 pb-5 rounded-b-3xl">
          <div className="flex items-start justify-between">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] text-white/80">{greetingByHour()},</div>
              <h1 className="mt-1 text-[26px] font-semibold tracking-tight">{student.name} 同学</h1>
              <div className="mt-0.5 text-[12.5px] text-white/75">{student.class_name}</div>
            </div>
            <button
              onClick={() => {
                localStorage.removeItem('student_class_id')
                localStorage.removeItem('student_name')
                router.push('/s')
              }}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0"
              aria-label="切换"
            >
              <LogOut size={14} className="text-white" />
            </button>
          </div>

          {/* 圆环 + slogan + 待办行 */}
          <div className="mt-4 flex items-center gap-4">
            {/* 圆形进度 */}
            <div className="relative shrink-0">
              <svg width={72} height={72} viewBox="0 0 72 72" className="-rotate-90">
                <circle cx="36" cy="36" r={RING_R} stroke="rgba(255,255,255,0.18)" strokeWidth="6" fill="none" />
                <circle
                  cx="36" cy="36" r={RING_R}
                  stroke="#fff" strokeWidth="6" fill="none"
                  strokeDasharray={`${ringDash} ${RING_C}`}
                  strokeLinecap="round"
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-[16px] font-mono font-semibold tabular leading-none">{masteryRate}<span className="text-[10px] font-normal">%</span></div>
                <div className="text-[9px] text-white/70 mt-0.5">已掌握</div>
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[13px] text-white/85 inline-flex items-center gap-1.5">
                <Sparkles size={12} className="text-student-warm" /> {slogan}
              </div>
              <div className="mt-1.5 text-[11.5px] text-white/75">
                错题本掌握 <span className="font-mono tabular text-white">{wrongbook_summary.initial_mastery}</span>
                <span className="text-white/50"> / </span>
                <span className="font-mono tabular text-white">{totalWrong}</span>
              </div>
            </div>
          </div>
        </div>

        {/* item 14: 连击 + 徽章卡，点击进入「我的进步」 */}
        <div className="px-4 mt-3">
          <button
            onClick={() => router.push(`/s/progress?classId=${classId}&studentName=${encodeURIComponent(studentName)}`)}
            className="w-full bg-white rounded-2xl border border-n-200 shadow-overlay p-4 flex items-center gap-3 active:scale-[0.99] transition"
          >
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                (gamification?.streak.current || 0) > 0
                  ? 'bg-student-warm/15 text-student-warm'
                  : 'bg-n-100 text-n-400'
              }`}
            >
              <Flame size={20} strokeWidth={2} />
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="text-[13.5px] text-n-900 font-medium">
                {(gamification?.streak.current || 0) > 0
                  ? `连续学习 ${gamification!.streak.current} 天`
                  : '开启你的学习连击'}
              </div>
              <div className="text-[11.5px] text-n-500 mt-0.5">
                {(gamification?.badge_earned_count || 0) > 0
                  ? `已点亮 ${gamification!.badge_earned_count} 枚徽章 · 看我的进步`
                  : '完成任意任务即可点亮连击与徽章'}
              </div>
            </div>
            <div className="text-right shrink-0 flex items-center gap-1">
              <div>
                <div className="text-[22px] font-mono font-semibold text-student tabular leading-none">
                  {gamification?.streak.current || 0}
                </div>
                <div className="text-[10.5px] text-n-400 mt-0.5">天连击</div>
              </div>
              <ChevronRight size={15} className="text-n-400" />
            </div>
          </button>
        </div>

        {/* 继续学习 */}
        {continueAction ? (
          <div className="px-4 mt-3">
            <button
              onClick={() => router.push(continueAction.target)}
              className="w-full bg-white rounded-2xl border border-n-200 p-4 flex items-center gap-3 active:scale-[0.99] transition"
            >
              <div className="w-12 h-12 rounded-xl bg-student-soft text-student flex items-center justify-center shrink-0">
                <BookOpenCheck size={22} strokeWidth={1.75} />
              </div>
              <div className="flex-1 text-left min-w-0">
                <div className="text-[11.5px] text-n-500">继续学习</div>
                <div className="text-[15px] font-semibold text-n-900 mt-0.5">{continueAction.label}</div>
              </div>
              <div className="w-9 h-9 rounded-full bg-student text-white flex items-center justify-center shrink-0 shadow-cta">
                <ArrowRight size={16} />
              </div>
            </button>
          </div>
        ) : null}

        {/* 老师重点关注（来自备课重点题）—— inline banner，下面是今日任务/错题本等卡片 */}
        <TeacherKeyQuestionsBanner />

        {/* 今日任务 */}
        {totalPending > 0 ? (
          <section className="px-4 mt-5">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="text-[15px] font-semibold text-n-900">今日任务</h2>
              <span className="text-[11.5px] text-n-500 tabular">
                <span className="font-mono">{totalPending}</span> 项 · 持续学习中
              </span>
            </div>
            <div className="space-y-2.5">
              {today_tasks.pending_homework_count > 0 ? (
                <button
                  onClick={() => setActiveTab('pending')}
                  className="w-full bg-white border border-n-200 rounded-xl p-3.5 flex items-center gap-3 hover:border-student transition text-left"
                >
                  <div className="w-9 h-9 rounded-lg bg-danger-soft text-danger flex items-center justify-center shrink-0">
                    <ListChecks size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] text-n-900 font-medium">作业 · 今晚截止</div>
                    <div className="text-[11.5px] text-n-500 mt-0.5">
                      <span className="font-mono">{today_tasks.pending_homework_count}</span> 个作业待完成
                    </div>
                  </div>
                  <ChevronRight size={14} className="text-n-400 shrink-0" />
                </button>
              ) : null}
              {today_tasks.pending_review_count > 0 ? (
                <button
                  onClick={() => router.push(`/s/wrongbook?studentName=${encodeURIComponent(studentName)}`)}
                  className="w-full bg-white border border-n-200 rounded-xl p-3.5 flex items-center gap-3 hover:border-student transition text-left"
                >
                  <div className="w-9 h-9 rounded-lg bg-ai-soft text-ai flex items-center justify-center shrink-0">
                    <Repeat size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] text-n-900 font-medium">错题本：今日复习</div>
                    <div className="text-[11.5px] text-n-500 mt-0.5">
                      <span className="font-mono">{today_tasks.pending_review_count}</span> 道
                    </div>
                  </div>
                  <ChevronRight size={14} className="text-n-400 shrink-0" />
                </button>
              ) : null}
              {today_tasks.pending_practice_count > 0 ? (
                <button
                  onClick={() => router.push(`/s/wrongbook?studentName=${encodeURIComponent(studentName)}&mastery=${encodeURIComponent('练习中')}`)}
                  className="w-full bg-white border border-n-200 rounded-xl p-3.5 flex items-center gap-3 hover:border-student transition text-left"
                >
                  <div className="w-9 h-9 rounded-lg bg-info-soft text-info flex items-center justify-center shrink-0">
                    <BookOpenCheck size={18} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[13.5px] text-n-900 font-medium">同类练习</div>
                    <div className="text-[11.5px] text-n-500 mt-0.5">
                      <span className="font-mono">{today_tasks.pending_practice_count}</span> 道待完成
                    </div>
                  </div>
                  <ChevronRight size={14} className="text-n-400 shrink-0" />
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* 自主练习入口——不必等老师派题，自己挑知识点练 */}
        <div className="px-4 mt-5">
          <button
            onClick={() => router.push(`/s/self-practice?classId=${classId}&studentName=${encodeURIComponent(studentName)}`)}
            className="w-full bg-white rounded-2xl border border-n-200 p-3.5 flex items-center gap-3 hover:border-student active:scale-[0.99] transition"
          >
            <div className="w-10 h-10 rounded-xl bg-ai-soft text-ai flex items-center justify-center shrink-0">
              <Sparkles size={20} strokeWidth={1.9} />
            </div>
            <div className="flex-1 text-left min-w-0">
              <div className="text-[13.5px] font-medium text-n-900">自主练习</div>
              <div className="text-[11.5px] text-n-500 mt-0.5">自己挑知识点，AI 出题练一练</div>
            </div>
            <ChevronRight size={15} className="text-n-400 shrink-0" />
          </button>
        </div>

        {/* 专项练习 */}
        <PracticeTasksSection classId={classId!} studentName={studentName!} router={router} />

        {/* 作业 tab */}
        <section className="px-4 mt-5">
          <h2 className="text-[15px] font-semibold text-n-900 mb-2.5">我的作业</h2>
          <div className="bg-n-100 rounded-lg p-1 flex gap-1 mb-3">
            {([
              { k: 'pending', label: `待完成`, n: homeworks.pending.length },
              { k: 'completed', label: `已完成`, n: homeworks.completed.length },
              { k: 'expired', label: `已过期`, n: homeworks.expired.length },
            ] as const).map(t => (
              <button
                key={t.k}
                onClick={() => setActiveTab(t.k)}
                className={`flex-1 h-8 rounded-md text-[12.5px] font-medium transition ${
                  activeTab === t.k ? 'bg-white text-student shadow-sm' : 'text-n-500'
                }`}
              >
                {t.label} <span className="font-mono tabular">({t.n})</span>
              </button>
            ))}
          </div>

          {activeTab === 'pending' ? (
            homeworks.pending.length === 0 ? (
              <EmptyCard text="暂无待完成作业" sub="太棒了，都完成啦！" />
            ) : (
              <div className="space-y-2.5">
                {homeworks.pending.map(hw => {
                  const isUrgent = !!hw.deadline && new Date(hw.deadline).getTime() - Date.now() < 86400000
                  const inProgress = draftMap[hw.id]
                  return (
                    <button
                      key={hw.id}
                      onClick={() => router.push(`/s/homework/${hw.id}`)}
                      className="w-full bg-white border border-n-200 rounded-xl p-4 text-left active:scale-[0.99] transition"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="text-[14px] font-medium text-n-900">{hw.title}</div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            {hw.subject ? <span className="chip bg-student-soft text-student-fg">{hw.subject}</span> : null}
                            <span className="text-[11.5px] text-n-500 tabular">
                              <span className="font-mono">{hw.question_count}</span> 题
                            </span>
                            {hw.deadline ? (
                              <span className={`text-[11.5px] tabular ${isUrgent ? 'text-danger' : 'text-n-500'}`}>
                                截止 {hw.deadline.replace('T', ' ').slice(5, 16)}
                              </span>
                            ) : null}
                            {inProgress ? <StatusChip status="进行中" /> : null}
                          </div>
                        </div>
                        {isUrgent ? <StatusChip status="即将截止" variant="danger" /> : null}
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          ) : null}

          {activeTab === 'completed' ? (
            homeworks.completed.length === 0 ? (
              <EmptyCard text="还没有完成过作业" />
            ) : (
              <div className="space-y-2.5">
                {homeworks.completed.map(hw => {
                  const rate = hw.max_score > 0 ? Math.round((hw.total_score / hw.max_score) * 100) : 0
                  return (
                    <button
                      key={hw.id}
                      onClick={() => router.push(`/s/homework/${hw.id}`)}
                      className="w-full bg-white border border-n-200 rounded-xl p-4 text-left active:scale-[0.99]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="text-[14px] font-medium text-n-900">{hw.title}</div>
                          <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                            {hw.subject ? <span className="chip bg-student-soft text-student-fg">{hw.subject}</span> : null}
                            <span className="text-[11.5px] text-n-500 tabular">
                              <span className="font-mono">{hw.question_count}</span> 题
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className={`font-mono font-semibold tabular ${rate >= 80 ? 'text-success' : rate >= 60 ? 'text-warning' : 'text-danger'}`}>
                            <span className="text-[18px]">{hw.total_score}</span>
                            <span className="text-[11px] text-n-400">/{hw.max_score}</span>
                          </div>
                          <div className="text-[10.5px] text-n-400 mt-0.5">正确率 {rate}%</div>
                        </div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          ) : null}

          {activeTab === 'expired' ? (
            homeworks.expired.length === 0 ? (
              <EmptyCard text="没有过期的作业" />
            ) : (
              <div className="space-y-2">
                {homeworks.expired.map(hw => (
                  <div key={hw.id} className="bg-white border border-n-200 rounded-lg p-3 flex items-center justify-between opacity-70">
                    <div className="min-w-0">
                      <div className="text-[13.5px] text-n-700 truncate">{hw.title}</div>
                      <div className="text-[11.5px] text-n-400 mt-0.5">{hw.subject} · {hw.question_count} 题</div>
                    </div>
                    <StatusChip status="已截止" />
                  </div>
                ))}
              </div>
            )
          ) : null}
        </section>

        {/* 错题本入口 */}
        <section className="px-4 mt-5">
          <h2 className="text-[15px] font-semibold text-n-900 mb-2.5">错题本</h2>
          <div className="bg-white border border-n-200 rounded-xl p-4">
            <div className="grid grid-cols-3 gap-3 mb-3">
              <Stat label="待处理" value={wrongbook_summary.pending + wrongbook_summary.viewed} tone="warning" />
              <Stat label="需巩固" value={wrongbook_summary.practicing + wrongbook_summary.needs_reinforcement} tone="info" />
              <Stat label="已掌握" value={wrongbook_summary.initial_mastery} tone="success" />
            </div>
            <button
              onClick={() => router.push(`/s/wrongbook?studentName=${encodeURIComponent(studentName)}`)}
              className="w-full h-10 rounded-lg bg-student text-white text-[13.5px] font-medium hover:opacity-90 inline-flex items-center justify-center gap-1.5"
            >
              进入错题本 <ArrowRight size={14} />
            </button>
          </div>
        </section>

        {/* 知识点掌握 */}
        {knowledge_mastery.length > 0 ? (
          <section className="px-4 mt-5">
            <h2 className="text-[15px] font-semibold text-n-900 mb-2.5">知识点掌握</h2>
            <div className="bg-white border border-n-200 rounded-xl divide-y divide-n-150">
              {knowledge_mastery.slice(0, 8).map(km => {
                const m = masteryLabel(km.status)
                return (
                  <div key={km.knowledge_point} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] text-n-900 truncate">{km.knowledge_point}</div>
                      <div className="text-[11px] text-n-500 mt-0.5 font-mono tabular">{km.correct}/{km.total} · 正确率 {km.rate}%</div>
                    </div>
                    <StatusChip status={m.label} variant={m.variant} />
                  </div>
                )
              })}
              {knowledge_mastery.length > 8 ? (
                <button
                  onClick={() => router.push(`/s/wrongbook?studentName=${encodeURIComponent(studentName)}`)}
                  className="w-full py-3 text-[12.5px] text-student hover:bg-n-50 transition"
                >
                  查看全部 {knowledge_mastery.length} 个
                </button>
              ) : null}
            </div>
          </section>
        ) : null}
      </div>
    </MobileFrame>
  )
}

function EmptyCard({ text, sub }: { text: string; sub?: string }) {
  return (
    <div className="bg-white border border-n-200 rounded-xl p-8 text-center">
      <AlertCircle size={20} className="text-n-300 mx-auto mb-2" />
      <p className="text-[13px] text-n-500">{text}</p>
      {sub ? <p className="text-[11.5px] text-n-400 mt-1">{sub}</p> : null}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone: 'success' | 'warning' | 'info' | 'danger' }) {
  const c = tone === 'success' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'info' ? 'text-info' : 'text-danger'
  return (
    <div className="text-center">
      <div className={`text-[22px] font-mono font-semibold tabular ${c}`}>{value}</div>
      <div className="text-[11px] text-n-500 mt-0.5">{label}</div>
    </div>
  )
}

// 专项练习 section（教师从答题卡派发的任务）
interface PracticeTaskListItem {
  task_id: number
  title: string
  knowledge_points: string[]
  total_items: number
  current_index: number
  correct_count: number
  progress_status: string
  finaltest_passed: boolean
  deadline: string | null
  created_at: string
}
function PracticeTasksSection({
  classId, studentName, router,
}: {
  classId: string
  studentName: string
  router: ReturnType<typeof useRouter>
}) {
  // 身份只信 student_session cookie；URL 上的 classId/studentName 仅用于导航
  const tasksUrl = classId && studentName ? `/api/student/practice-tasks` : null
  const { data: tasksData, loading } = useApi<PracticeTaskListItem[]>(tasksUrl)
  const tasks = Array.isArray(tasksData) ? tasksData : []

  if (loading || tasks.length === 0) return null
  const pending = tasks.filter(t => t.progress_status !== 'passed' && t.progress_status !== 'failed_final')
  const done = tasks.filter(t => t.progress_status === 'passed')
  return (
    <section className="px-4 mt-5">
      <div className="flex items-center justify-between mb-2.5">
        <h2 className="text-[15px] font-semibold text-n-900">专项练习</h2>
        {pending.length > 0 ? (
          <span className="text-[11.5px] text-n-500 tabular">
            <span className="font-mono">{pending.length}</span> 个待做
          </span>
        ) : null}
      </div>
      <div className="space-y-2.5">
        {tasks.map(t => {
          const pct = t.total_items > 0 ? Math.round((t.current_index / t.total_items) * 100) : 0
          const isDone = t.progress_status === 'done_practice' || t.progress_status === 'passed'
          return (
            <button
              key={t.task_id}
              onClick={() => router.push(`/s/practice/${t.task_id}?classId=${classId}&studentName=${encodeURIComponent(studentName)}`)}
              className="w-full bg-white border border-n-200 rounded-xl p-3.5 flex items-center gap-3 hover:border-student transition text-left"
            >
              <div className="w-9 h-9 rounded-lg bg-ai-soft text-ai flex items-center justify-center shrink-0">
                <Sparkles size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[13.5px] text-n-900 font-medium truncate">{t.title}</div>
                <div className="text-[11.5px] text-n-500 mt-0.5">
                  {isDone
                    ? `已完成 · ${t.correct_count}/${t.total_items} 正确`
                    : `进度 ${t.current_index}/${t.total_items}（${pct}%）`}
                  {t.deadline ? <span className="ml-2 text-warning">截止 {t.deadline}</span> : null}
                </div>
                {t.knowledge_points.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {t.knowledge_points.slice(0, 3).map(kp => (
                      <span key={kp} className="text-[10.5px] bg-n-100 text-n-600 rounded px-1.5 py-0">{kp}</span>
                    ))}
                  </div>
                ) : null}
              </div>
              <ChevronRight size={14} className="text-n-400 shrink-0" />
            </button>
          )
        })}
      </div>
    </section>
  )
}

/** dashboard 顶部"老师重点题"banner——自取一次 API，没有就不显示 */
function TeacherKeyQuestionsBanner() {
  const [total, setTotal] = useState<number | null>(null)
  useEffect(() => {
    let cancel = false
    fetch('/api/student/teacher-key-questions')
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (!cancel && d) setTotal(d.total || 0) })
      .catch(() => { /* 静默：dashboard 别因此挂掉 */ })
    return () => { cancel = true }
  }, [])
  if (total === null || total === 0) return null
  return (
    <div className="px-4 mt-3">
      <Link
        href="/s/key-questions"
        className="block w-full bg-gradient-to-r from-warning-soft to-yellow-50 border border-warning/40 rounded-2xl p-4 active:scale-[0.99] transition"
      >
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-warning/15 text-warning flex items-center justify-center shrink-0">
            <Star size={22} strokeWidth={1.75} fill="currentColor" />
          </div>
          <div className="flex-1 text-left min-w-0">
            <div className="text-[11.5px] text-warning">老师重点关注</div>
            <div className="text-[15px] font-semibold text-n-900 mt-0.5">
              📌 老师标了 <span className="font-mono">{total}</span> 道重点题
            </div>
            <div className="text-[11.5px] text-n-500 mt-0.5">含答案 / 解析 / 同类题，点击复习</div>
          </div>
          <ArrowRight size={16} className="shrink-0 text-warning" />
        </div>
      </Link>
    </div>
  )
}
