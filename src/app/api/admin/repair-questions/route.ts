import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireAdmin } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * POST /api/admin/repair-questions
 *
 * 修复历史数据中"AI 把 [图片N] 占位符吃掉"的存量问题。
 *
 * 修复策略：
 *   1. imported_questions：对比 source_text 与 question_text，如果 source_text 含 [图片N]
 *      但 question_text 不含，把缺失的 [图片N] 补回 question_text 末尾。
 *   2. objective_questions：没有 source_text 字段无法对比，跳过（新作业由 P3-B 选题时把
 *      [图片N] 转换为完整的 markdown 图片，老作业受影响时只能手动编辑题目）。
 *
 * 此 API 是幂等的：再次调用不会重复追加（因为 question_text 已经包含占位符）。
 */
export async function POST(_req: NextRequest) {
  try {
    const auth = await requireAdmin()
    if (auth instanceof NextResponse) return auth

    let importedRepaired = 0
    let importedScanned = 0

    const importedRows = db.prepare(
      'SELECT id, question_text, source_text FROM imported_questions'
    ).all() as { id: number; question_text: string; source_text: string }[]

    const updateStmt = db.prepare(
      "UPDATE imported_questions SET question_text = ?, updated_at = datetime('now','localtime') WHERE id = ?"
    )

    for (const row of importedRows) {
      importedScanned++
      const sourceImgs: string[] = (row.source_text || '').match(/\[图片\d+\]/g) || []
      const textImgs: string[] = (row.question_text || '').match(/\[图片\d+\]/g) || []
      const missing: string[] = []
      for (const p of sourceImgs) {
        if (!textImgs.includes(p) && !missing.includes(p)) missing.push(p)
      }
      if (missing.length > 0) {
        const cur = row.question_text || ''
        const newText = cur.trimEnd() + (cur.trim() ? '\n' : '') + missing.join('')
        updateStmt.run(newText, row.id)
        importedRepaired++
      }
    }

    return NextResponse.json({
      message: '修复完成',
      imported_scanned: importedScanned,
      imported_repaired: importedRepaired,
    })
  } catch (error: unknown) {
    return apiError(error, '修复题目错误', '修复失败')
  }
}
