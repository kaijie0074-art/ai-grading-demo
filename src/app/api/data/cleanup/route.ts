import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// POST: 安全清理测试数据
// 鉴权：跨教师批量删除数据，仅限 admin。
export async function POST(req: NextRequest) {
  try {
    const scope = await requireAdmin()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { confirm, targets } = body as {
      confirm: boolean
      targets: string[]
    }

    if (!confirm) {
      return NextResponse.json({ error: '请确认删除操作' }, { status: 400 })
    }

    if (!targets || targets.length === 0) {
      return NextResponse.json({ error: '请选择要清理的数据类型' }, { status: 400 })
    }

    const results: Record<string, number> = {}

    const cleanup = db.transaction(() => {
      for (const target of targets) {
        switch (target) {
          case 'test_homeworks': {
            // 删除标题包含"测试"或"test"的作业（级联删除题目、提交、答案）
            const r = db.prepare(`DELETE FROM objective_homeworks WHERE title LIKE '%测试%' OR title LIKE '%test%'`).run()
            results['测试作业'] = r.changes
            break
          }
          case 'test_submissions': {
            // 删除学生姓名包含"测试"或"test"的提交
            const r = db.prepare(`DELETE FROM objective_submissions WHERE student_name LIKE '%测试%' OR student_name LIKE '%test%'`).run()
            results['测试提交'] = r.changes
            break
          }
          case 'test_reports': {
            // 删除学生姓名包含"测试"或"test"的周报
            const r = db.prepare(`DELETE FROM parent_reports WHERE student_name LIKE '%测试%' OR student_name LIKE '%test%'`).run()
            results['测试周报'] = r.changes
            break
          }
          case 'draft_reports': {
            // 删除草稿状态的周报
            const r = db.prepare(`DELETE FROM parent_reports WHERE status = 'draft'`).run()
            results['草稿周报'] = r.changes
            break
          }
          case 'old_analyses': {
            // 删除 30 天前的错题分析
            const r = db.prepare(`DELETE FROM wrong_question_analyses WHERE created_at < datetime('now', '-30 days', 'localtime')`).run()
            results['过期错题分析'] = r.changes
            break
          }
          case 'practice_data': {
            // 删除所有练习记录和练习题
            const r1 = db.prepare('DELETE FROM practice_attempts').run()
            const r2 = db.prepare('DELETE FROM practice_questions').run()
            results['练习记录'] = r1.changes
            results['练习题'] = r2.changes
            break
          }
        }
      }
    })

    cleanup()

    return NextResponse.json({ message: '清理完成', results })
  } catch (error: unknown) {
    return apiError(error, '数据清理错误', '清理失败')
  }
}
