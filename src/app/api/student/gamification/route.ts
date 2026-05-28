import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'
import { getStudentSession } from '@/lib/student-session'

// item 14: 学生游戏化（连击 / 徽章 / 知识点地图）
// 全部由 objective_submissions / objective_answers 实时计算，无需在提交路由埋点，结果始终与真实数据一致。
// security: 身份只信 student_session（旧版 query 参数 class_id / student_name 已移除——任何人都能伪造）。

interface SubRow {
  total_score: number
  max_score: number
  submitted_at: string
}
interface AnsRow {
  is_correct: number
  knowledge_point: string
}

function dayStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function shiftDay(s: string, delta: number): string {
  const d = new Date(s + 'T00:00:00')
  d.setDate(d.getDate() + delta)
  return dayStr(d)
}

export async function GET(req: NextRequest) {
  try {
    const session = await getStudentSession(req)
    if (!session) return NextResponse.json({ error: '请先登录' }, { status: 401 })
    const studentId = session.student_id
    const classId = session.class_id

    // 按 student_id 取作业；class_id 仅当 session 有班级时作为过滤——避免跨班数据混入
    const subs = (classId != null
      ? db.prepare(
          `SELECT os.total_score AS total_score, os.max_score AS max_score, os.submitted_at AS submitted_at
           FROM objective_submissions os
           JOIN objective_homeworks oh ON oh.id = os.homework_id
           WHERE os.student_id = ? AND oh.class_id = ?`,
        ).all(studentId, classId)
      : db.prepare(
          `SELECT os.total_score AS total_score, os.max_score AS max_score, os.submitted_at AS submitted_at
           FROM objective_submissions os
           WHERE os.student_id = ?`,
        ).all(studentId)) as SubRow[]

    const answers = (classId != null
      ? db.prepare(
          `SELECT oa.is_correct AS is_correct, oa.knowledge_point AS knowledge_point
           FROM objective_answers oa
           JOIN objective_submissions os ON os.id = oa.submission_id
           JOIN objective_homeworks oh ON oh.id = os.homework_id
           WHERE os.student_id = ? AND oh.class_id = ?`,
        ).all(studentId, classId)
      : db.prepare(
          `SELECT oa.is_correct AS is_correct, oa.knowledge_point AS knowledge_point
           FROM objective_answers oa
           JOIN objective_submissions os ON os.id = oa.submission_id
           WHERE os.student_id = ?`,
        ).all(studentId)) as AnsRow[]

    // ── 连击：有作业提交的不同日期 ──
    const activeDays = Array.from(
      new Set(subs.map(s => (s.submitted_at || '').slice(0, 10)).filter(Boolean)),
    ).sort()
    const today = dayStr(new Date())
    const yesterday = shiftDay(today, -1)
    // 当前连击：从最近一天往前数连续天数（最近一天须为今天或昨天才算"在连"）
    let current = 0
    if (activeDays.length > 0) {
      const desc = [...activeDays].reverse()
      if (desc[0] === today || desc[0] === yesterday) {
        let expect = desc[0]
        for (const d of desc) {
          if (d === expect) {
            current++
            expect = shiftDay(expect, -1)
          } else if (d < expect) {
            break
          }
        }
      }
    }
    // 最长连击
    let longest = 0
    let run = 0
    let prev = ''
    for (const d of activeDays) {
      run = prev && shiftDay(prev, 1) === d ? run + 1 : 1
      if (run > longest) longest = run
      prev = d
    }

    // ── 累计 ──
    const totalCorrect = answers.filter(a => a.is_correct === 1).length
    const totalAttempts = answers.length
    const homeworks = subs.length
    const overallRate = totalAttempts > 0 ? totalCorrect / totalAttempts : 0
    const hasPerfect = subs.some(s => s.max_score > 0 && s.total_score >= s.max_score)

    // ── 徽章目录（earned 由真实数据判定；progress/target 让未解锁徽章可见"还差多少"）──
    const overallPct = Math.round(overallRate * 100)
    const badges = [
      { id: 'first', name: '起步', desc: '完成第一份作业', icon: 'Rocket', earned: homeworks >= 1, progress: Math.min(homeworks, 1), target: 1 },
      { id: 'streak3', name: '三日坚持', desc: '连续 3 天学习', icon: 'Flame', earned: longest >= 3, progress: Math.min(longest, 3), target: 3 },
      { id: 'streak7', name: '一周不断', desc: '连续 7 天学习', icon: 'Flame', earned: longest >= 7, progress: Math.min(longest, 7), target: 7 },
      { id: 'correct30', name: '小试牛刀', desc: '累计答对 30 题', icon: 'Target', earned: totalCorrect >= 30, progress: Math.min(totalCorrect, 30), target: 30 },
      { id: 'correct100', name: '百题斩', desc: '累计答对 100 题', icon: 'Swords', earned: totalCorrect >= 100, progress: Math.min(totalCorrect, 100), target: 100 },
      { id: 'perfect', name: '满分时刻', desc: '一次作业全部答对', icon: 'Star', earned: hasPerfect, progress: hasPerfect ? 1 : 0, target: 1 },
      { id: 'sharp', name: '火眼金睛', desc: '整体正确率达 85%', icon: 'Eye', earned: homeworks >= 3 && overallRate >= 0.85, progress: Math.min(overallPct, 85), target: 85 },
    ]

    // ── 知识点地图 ──
    const kpMap = new Map<string, { correct: number; total: number }>()
    for (const a of answers) {
      const kp = (a.knowledge_point || '').trim()
      if (!kp) continue
      const e = kpMap.get(kp) || { correct: 0, total: 0 }
      e.total++
      if (a.is_correct === 1) e.correct++
      kpMap.set(kp, e)
    }
    const knowledgeMap = Array.from(kpMap.entries())
      .map(([point, v]) => {
        const rate = v.total > 0 ? Math.round((v.correct / v.total) * 100) : 0
        const level = rate >= 80 ? 'mastered' : rate >= 50 ? 'learning' : 'weak'
        return { point, correct: v.correct, total: v.total, rate, level }
      })
      .sort((a, b) => a.rate - b.rate)

    return NextResponse.json({
      streak: { current, longest },
      totals: { correct: totalCorrect, attempts: totalAttempts, homeworks },
      badges,
      badge_earned_count: badges.filter(b => b.earned).length,
      knowledge_map: knowledgeMap,
    })
  } catch (error) {
    return apiError(error, '获取游戏化数据错误', '获取失败')
  }
}
