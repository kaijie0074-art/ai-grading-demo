'use client'

import { useState, useEffect } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, Loader2, TrendingUp, TrendingDown, Minus, Award, Target, ClipboardCheck,
  Rocket, Flame, Swords, Star, Eye, Lock, Map as MapIcon, PartyPopper,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import MobileFrame from '@/components/mobile/MobileFrame'
import { useApi } from '@/hooks/useApi'

interface ProgressPoint {
  label: string
  title: string
  accuracy: number
  score: number
  max: number
}
interface ProgressData {
  points: ProgressPoint[]
  stats: {
    homeworks_done: number
    avg_accuracy: number
    best_accuracy: number
    trend: number
  }
}

interface Badge {
  id: string
  name: string
  desc: string
  icon: string
  earned: boolean
  progress: number
  target: number
}
interface KnowledgeTile {
  point: string
  correct: number
  total: number
  rate: number
  level: 'mastered' | 'learning' | 'weak'
}
interface GamificationData {
  streak: { current: number; longest: number }
  badges: Badge[]
  badge_earned_count: number
  knowledge_map: KnowledgeTile[]
}

// item 14: 徽章图标名 → lucide 组件
const BADGE_ICONS: Record<string, LucideIcon> = {
  Rocket, Flame, Target, Swords, Star, Eye,
}

// 手绘 SVG 成长曲线：正确率随作业次数变化
function GrowthCurve({ points }: { points: ProgressPoint[] }) {
  const VB_W = 320
  const VB_H = 132
  const padL = 10
  const padR = 10
  const padT = 14
  const padB = 24
  const plotW = VB_W - padL - padR
  const plotH = VB_H - padT - padB
  const n = points.length

  const xAt = (i: number) => (n <= 1 ? VB_W / 2 : padL + (i * plotW) / (n - 1))
  const yAt = (acc: number) => padT + plotH - (Math.max(0, Math.min(100, acc)) / 100) * plotH

  const linePts = points.map((p, i) => `${xAt(i)},${yAt(p.accuracy)}`).join(' ')
  const areaPts = `${padL},${padT + plotH} ${linePts} ${xAt(n - 1)},${padT + plotH}`
  // 标签密度：点多时只标首/中/尾
  const showLabel = (i: number) => n <= 6 || i === 0 || i === n - 1 || i === Math.floor((n - 1) / 2)

  return (
    <svg viewBox={`0 0 ${VB_W} ${VB_H}`} className="w-full text-student" preserveAspectRatio="none">
      {/* 60% 参考线 */}
      <line x1={padL} y1={yAt(60)} x2={VB_W - padR} y2={yAt(60)}
        stroke="currentColor" strokeOpacity="0.15" strokeWidth="1" strokeDasharray="3 3" />
      {n > 1 && (
        <polygon points={areaPts} fill="currentColor" fillOpacity="0.1" />
      )}
      {n > 1 && (
        <polyline points={linePts} fill="none" stroke="currentColor" strokeWidth="2"
          strokeLinejoin="round" strokeLinecap="round" />
      )}
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={xAt(i)} cy={yAt(p.accuracy)} r="3.2" fill="#fff" stroke="currentColor" strokeWidth="2" />
          {showLabel(i) && (
            <text x={xAt(i)} y={yAt(p.accuracy) - 7} textAnchor="middle"
              className="fill-n-500" fontSize="9">{p.accuracy}</text>
          )}
          {showLabel(i) && (
            <text x={xAt(i)} y={VB_H - 7} textAnchor="middle"
              className="fill-n-400" fontSize="8.5">{p.label}</text>
          )}
        </g>
      ))}
    </svg>
  )
}

export default function StudentProgressPage() {
  const router = useRouter()
  const search = useSearchParams()
  const classId = search.get('classId') || ''
  const studentName = search.get('studentName') || ''

  // 身份只信 student_session cookie；URL 上的 classId/studentName 仅用于本地显示和导航回跳
  const url = classId && studentName ? `/api/student/progress` : null
  const { data, loading } = useApi<ProgressData>(url)

  // item 14: 游戏化数据（徽章 / 知识点地图 / 连击）
  const gamificationUrl = classId && studentName ? `/api/student/gamification` : null
  const { data: game } = useApi<GamificationData>(gamificationUrl)

  // item 14: 新解锁徽章庆祝——与 localStorage 里"已看过的徽章"对比，新增的弹庆祝条
  const [newBadges, setNewBadges] = useState<string[]>([])
  useEffect(() => {
    if (!game || !studentName) return
    const key = `seen_badges:${studentName}`
    let seen: string[] = []
    try {
      seen = JSON.parse(localStorage.getItem(key) || '[]')
    } catch {
      seen = []
    }
    const earned = game.badges.filter(b => b.earned).map(b => b.id)
    const fresh = earned.filter(id => !seen.includes(id))
    if (fresh.length > 0) {
      setNewBadges(fresh)
      localStorage.setItem(key, JSON.stringify(earned))
    }
  }, [game, studentName])

  const back = () =>
    router.push(`/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(studentName)}`)

  return (
    <MobileFrame>
      <div className="bg-gradient-to-br from-student to-student-fg text-white px-5 pt-3 pb-8 rounded-b-3xl">
        <button onClick={back} className="text-[12.5px] text-white/85 inline-flex items-center gap-1 mb-3">
          <ArrowLeft size={13} /> 返回学习中心
        </button>
        <h1 className="text-[24px] font-semibold tracking-tight">我的进步</h1>
        <p className="mt-1 text-[12.5px] text-white/80">每完成一份作业，都会记在这条成长曲线上</p>
      </div>

      <div className="px-4 pb-10 -mt-4">
        {loading ? (
          <div className="py-20 text-center text-n-400 text-[13px] flex items-center justify-center gap-2">
            <Loader2 size={15} className="animate-spin text-student" /> 加载中...
          </div>
        ) : !data || data.points.length === 0 ? (
          <div className="bg-white border border-n-200 rounded-2xl shadow-overlay p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-student-soft text-student flex items-center justify-center mx-auto mb-3">
              <TrendingUp size={22} />
            </div>
            <div className="text-[14px] font-medium text-n-700">还没有成长记录</div>
            <div className="text-[12.5px] text-n-500 mt-1">完成第一份作业后，这里会出现你的进步曲线。</div>
            <button
              onClick={back}
              className="mt-4 inline-flex items-center h-9 px-4 rounded-lg bg-student text-white text-[13px]"
            >
              去看看作业
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* item 14: 新解锁徽章庆祝 */}
            {newBadges.length > 0 && game && (
              <div className="bg-gradient-to-br from-student to-student-fg text-white rounded-2xl p-4 flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <PartyPopper size={22} />
                </div>
                <div className="min-w-0">
                  <div className="text-[14px] font-semibold">恭喜解锁新徽章！</div>
                  <div className="text-[12px] text-white/85 mt-0.5">
                    {game.badges
                      .filter(b => newBadges.includes(b.id))
                      .map(b => b.name)
                      .join('、')}　继续加油 🎉
                  </div>
                </div>
              </div>
            )}

            {/* 汇总卡 */}
            <div className="grid grid-cols-3 gap-2.5">
              <StatBox icon={ClipboardCheck} label="完成作业" value={`${data.stats.homeworks_done}`} unit="份" />
              <StatBox icon={Target} label="平均正确率" value={`${data.stats.avg_accuracy}`} unit="%" />
              <StatBox icon={Award} label="最高正确率" value={`${data.stats.best_accuracy}`} unit="%" />
            </div>

            {/* 趋势 */}
            <div
              className={`rounded-2xl border p-4 flex items-center gap-3 ${
                data.stats.trend > 0
                  ? 'bg-success-soft border-success/25'
                  : data.stats.trend < 0
                    ? 'bg-warning-soft border-warning/25'
                    : 'bg-n-50 border-n-200'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  data.stats.trend > 0
                    ? 'bg-success/15 text-success'
                    : data.stats.trend < 0
                      ? 'bg-warning/15 text-warning'
                      : 'bg-n-200 text-n-500'
                }`}
              >
                {data.stats.trend > 0 ? (
                  <TrendingUp size={20} />
                ) : data.stats.trend < 0 ? (
                  <TrendingDown size={20} />
                ) : (
                  <Minus size={20} />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-[13.5px] font-medium text-n-900">
                  {data.stats.trend > 0
                    ? `正确率在稳步上升 +${data.stats.trend}%`
                    : data.stats.trend < 0
                      ? `最近正确率下滑 ${data.stats.trend}%`
                      : '正确率保持平稳'}
                </div>
                <div className="text-[11.5px] text-n-500 mt-0.5">
                  {data.stats.trend > 0
                    ? '保持这个节奏，继续加油！'
                    : data.stats.trend < 0
                      ? '别灰心，多练错题就能追回来。'
                      : '完成更多作业能看出更清晰的趋势。'}
                </div>
              </div>
            </div>

            {/* 成长曲线 */}
            <div className="bg-white border border-n-200 rounded-2xl p-4">
              <div className="text-[13px] font-semibold text-n-900 mb-2">正确率成长曲线</div>
              <GrowthCurve points={data.points} />
              <div className="text-[10.5px] text-n-400 text-center mt-1">虚线为 60% 参考线</div>
            </div>

            {/* 逐次记录 */}
            <div className="bg-white border border-n-200 rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-n-100 text-[13px] font-semibold text-n-900">
                作业记录
              </div>
              <ul className="divide-y divide-n-100">
                {[...data.points].reverse().map((p, i) => (
                  <li key={i} className="px-4 py-2.5 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] text-n-800 truncate">{p.title}</div>
                      <div className="text-[11px] text-n-400 mt-0.5">{p.label} · 得分 {p.score}/{p.max}</div>
                    </div>
                    <div className="shrink-0 w-20">
                      <div className="flex items-center justify-end gap-1.5">
                        <div className="flex-1 h-1.5 bg-n-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              p.accuracy >= 80 ? 'bg-success' : p.accuracy >= 60 ? 'bg-warning' : 'bg-danger'
                            }`}
                            style={{ width: `${p.accuracy}%` }}
                          />
                        </div>
                        <span className="text-[12px] font-mono tabular text-n-700 w-8 text-right">
                          {p.accuracy}%
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* item 14: 我的徽章 */}
            {game && game.badges.length > 0 && (
              <div className="bg-white border border-n-200 rounded-2xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="text-[13px] font-semibold text-n-900">我的徽章</div>
                  <div className="text-[11.5px] text-n-500">
                    已点亮 {game.badge_earned_count}/{game.badges.length}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  {game.badges.map(b => {
                    const Icon = BADGE_ICONS[b.icon] || Award
                    const pct = b.target > 0 ? Math.min(100, Math.round((b.progress / b.target) * 100)) : 0
                    return (
                      <div
                        key={b.id}
                        className={`rounded-xl border p-2.5 text-center ${
                          b.earned ? 'border-student/30 bg-student-soft/40' : 'border-n-200 bg-n-50'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full flex items-center justify-center mx-auto mb-1 ${
                            b.earned ? 'bg-student text-white' : 'bg-n-200 text-n-400'
                          }`}
                        >
                          {b.earned ? <Icon size={17} /> : <Lock size={15} />}
                        </div>
                        <div className={`text-[11.5px] font-medium ${b.earned ? 'text-n-900' : 'text-n-400'}`}>
                          {b.name}
                        </div>
                        <div className="text-[10px] text-n-400 mt-0.5 leading-tight">{b.desc}</div>
                        {/* 未解锁徽章显示"还差多少"——把徽章变成可追逐的目标 */}
                        {b.earned ? (
                          <div className="text-[10px] text-success mt-1">已点亮</div>
                        ) : (
                          <div className="mt-1.5">
                            <div className="h-1 bg-n-200 rounded-full overflow-hidden">
                              <div className="h-full bg-student rounded-full" style={{ width: `${pct}%` }} />
                            </div>
                            <div className="text-[10px] text-n-400 mt-0.5 font-mono tabular">
                              {b.progress}/{b.target}
                            </div>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* item 14: 知识点地图 */}
            {game && game.knowledge_map.length > 0 && (
              <div className="bg-white border border-n-200 rounded-2xl p-4">
                <div className="text-[13px] font-semibold text-n-900 mb-1 inline-flex items-center gap-1.5">
                  <MapIcon size={14} className="text-student" /> 知识点地图
                </div>
                <div className="text-[11px] text-n-400 mb-3">
                  颜色代表掌握程度——绿=已掌握，黄=巩固中，红=待加强。点知识点即可练一练。
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {game.knowledge_map.map(k => {
                    const cls =
                      k.level === 'mastered'
                        ? 'bg-success-soft text-success border-success/30'
                        : k.level === 'learning'
                          ? 'bg-warning-soft text-warning border-warning/30'
                          : 'bg-danger-soft text-danger border-danger/30'
                    return (
                      <button
                        key={k.point}
                        onClick={() =>
                          router.push(
                            `/s/self-practice?classId=${classId}&studentName=${encodeURIComponent(
                              studentName,
                            )}&kp=${encodeURIComponent(k.point)}`,
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11.5px] transition hover:brightness-95 ${cls}`}
                        title={`答对 ${k.correct}/${k.total}，点击练一练`}
                      >
                        {k.point}
                        <span className="font-mono tabular opacity-70">{k.rate}%</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </MobileFrame>
  )
}

function StatBox({
  icon: Icon,
  label,
  value,
  unit,
}: {
  icon: typeof Target
  label: string
  value: string
  unit: string
}) {
  return (
    <div className="bg-white border border-n-200 rounded-xl p-3 text-center">
      <Icon size={15} className="text-student mx-auto mb-1" />
      <div className="text-[18px] font-mono font-semibold tabular text-n-900 leading-none">
        {value}
        <span className="text-[11px] text-n-400 font-normal"> {unit}</span>
      </div>
      <div className="text-[10.5px] text-n-500 mt-1">{label}</div>
    </div>
  )
}
