import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * GET /api/teacher/key-question-stats?class_id=N(optional)
 *
 * 备课"重点题"统计——教师在 lesson-prep 标 ⭐ 的题，作为"预测易错点"纳入统计。
 *
 * 不传 class_id：返回 owner 所有班级的聚合
 * 传 class_id：返回该班级专属
 *
 * 返回：
 *   - total: 总重点题数
 *   - by_class: 按班级分组 [{ class_id, class_name, count, top_kp }]
 *   - by_knowledge_point: 按考点 top N [{ knowledge_point, count, sample_class[] }]
 *   - by_difficulty: 按难度分布 [{ difficulty, count }]
 *   - lesson_prep_count: 涉及多少份备课
 */

interface LessonItem {
  is_key?: boolean
  knowledge_point?: string
  difficulty?: number
  question_text?: string
}

export async function GET(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const classIdParam = req.nextUrl.searchParams.get('class_id')
    const classIdFilter = classIdParam ? parseInt(classIdParam) : null

    // 查 owner 的所有备课（admin 透视全部）
    const where: string[] = []
    const params: unknown[] = []
    if (!scope.isAdmin) {
      where.push('lp.owner_teacher_id = ?')
      params.push(scope.teacherId)
    }
    if (classIdFilter) {
      where.push('lp.class_id = ?')
      params.push(classIdFilter)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

    const lessonPreps = db.prepare(`
      SELECT lp.id, lp.paper_name, lp.class_id, c.name AS class_name, lp.items_json
      FROM lesson_preps lp
      LEFT JOIN classes c ON c.id = lp.class_id
      ${whereSql}
      ORDER BY lp.updated_at DESC
    `).all(...params) as Array<{ id: number; paper_name: string; class_id: number | null; class_name: string | null; items_json: string }>

    // 聚合
    let total = 0
    const lessonPrepIds = new Set<number>()
    const byClass = new Map<string, { class_id: number | null; class_name: string; count: number; kp_counts: Map<string, number> }>()
    const byKp = new Map<string, { count: number; classes: Set<string> }>()
    const byDifficulty = new Map<number, number>()

    for (const lp of lessonPreps) {
      let items: LessonItem[] = []
      try { items = JSON.parse(lp.items_json) } catch { continue }
      const keyItems = items.filter(it => it?.is_key && it.question_text)
      if (keyItems.length === 0) continue

      lessonPrepIds.add(lp.id)
      total += keyItems.length

      const cKey = `${lp.class_id ?? 'none'}`
      const cName = lp.class_name || '（未分班）'
      if (!byClass.has(cKey)) byClass.set(cKey, { class_id: lp.class_id, class_name: cName, count: 0, kp_counts: new Map() })
      const cBucket = byClass.get(cKey)!
      cBucket.count += keyItems.length

      for (const it of keyItems) {
        const kp = (it.knowledge_point || '').trim() || '（未标注）'
        cBucket.kp_counts.set(kp, (cBucket.kp_counts.get(kp) || 0) + 1)

        if (!byKp.has(kp)) byKp.set(kp, { count: 0, classes: new Set() })
        const kpBucket = byKp.get(kp)!
        kpBucket.count += 1
        kpBucket.classes.add(cName)

        const d = Math.max(1, Math.min(5, it.difficulty || 3))
        byDifficulty.set(d, (byDifficulty.get(d) || 0) + 1)
      }
    }

    return NextResponse.json({
      total,
      lesson_prep_count: lessonPrepIds.size,
      by_class: Array.from(byClass.values())
        .map(c => ({
          class_id: c.class_id,
          class_name: c.class_name,
          count: c.count,
          // 该班级 top 3 知识点
          top_kp: Array.from(c.kp_counts.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map(([kp, count]) => ({ knowledge_point: kp, count })),
        }))
        .sort((a, b) => b.count - a.count),
      by_knowledge_point: Array.from(byKp.entries())
        .map(([kp, v]) => ({ knowledge_point: kp, count: v.count, sample_class: Array.from(v.classes).slice(0, 3) }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
      by_difficulty: [1, 2, 3, 4, 5]
        .map(d => ({ difficulty: d, count: byDifficulty.get(d) || 0 }))
        .filter(x => x.count > 0),
    })
  } catch (error) {
    return apiError(error, '获取重点题统计失败', '加载失败')
  }
}
