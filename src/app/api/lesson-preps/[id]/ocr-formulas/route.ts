import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { sanitizeItem, type LessonPrepItem } from '@/lib/lesson-prep'
import { ocrAllInText } from '@/lib/formula-ocr'
import { friendlyAIError } from '@/lib/ai-error'
import { logger } from '@/lib/logger'

interface DBRow {
  id: number
  items_json: string
  owner_teacher_id: number | null
}

// 大批量 vision 调用，给宽松 maxDuration
export const maxDuration = 300

const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)]+)\)/g

/**
 * POST /api/lesson-preps/[id]/ocr-formulas
 * body: { item_index?: number, only_fragmented?: boolean }
 *
 * 用 vision AI 把题面里的公式 PNG 识别成纯文字，替换 markdown image 占位符。
 *
 * - item_index 指定：只 OCR 这一道题
 * - item_index 不传 + only_fragmented=true（默认）：OCR 所有占位符 ≥ 3 的重点题
 * - item_index 不传 + only_fragmented=false：OCR 全部题
 *
 * 注意：docx 上传时 parse 路由已经自动 OCR（合并进智能解析流程），此路由作为
 * 教师"补刀"重 OCR 用——比如换了 model 想重跑、或者第一遍漏识别想再试。
 */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT id, items_json, owner_teacher_id FROM lesson_preps WHERE id = ?`).get(params.id) as DBRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '备课不存在' }, { status: 404 })
  }

  let items: LessonPrepItem[] = []
  try { items = JSON.parse(row.items_json) } catch { /* ignore */ }

  const body = await req.json().catch(() => ({})) as { item_index?: number; only_fragmented?: boolean }
  const singleIdx = typeof body.item_index === 'number' ? body.item_index : null
  const onlyFragmented = body.only_fragmented !== false

  // 收集需要 OCR 的题目
  const targetIndices: number[] = []
  if (singleIdx !== null) {
    if (singleIdx < 0 || singleIdx >= items.length) {
      return NextResponse.json({ error: 'item_index 越界' }, { status: 400 })
    }
    targetIndices.push(singleIdx)
  } else {
    for (let i = 0; i < items.length; i++) {
      const qt = items[i]?.question_text || ''
      const phCount = (qt.match(MARKDOWN_IMAGE_RE) || []).filter(m => /eq_\d+/.test(m)).length
      if (phCount === 0) continue
      if (onlyFragmented && phCount < 3) continue
      targetIndices.push(i)
    }
  }

  if (targetIndices.length === 0) {
    return NextResponse.json({ message: '没有需要 OCR 的题', items })
  }

  try {
    let totalOcr = 0, totalReplaced = 0, totalFailed = 0
    for (const idx of targetIndices) {
      const result = await ocrAllInText(items[idx].question_text)
      if (result.replacedCount > 0) {
        items[idx] = sanitizeItem({ ...items[idx], question_text: result.newText }) || items[idx]
      }
      totalOcr += result.ocrCount
      totalReplaced += result.replacedCount
      totalFailed += result.failedCount
    }

    db.prepare(`UPDATE lesson_preps SET items_json = ?, updated_at = datetime('now','localtime') WHERE id = ?`)
      .run(JSON.stringify(items), row.id)

    logger.info(`[ocr-formulas] 完成：OCR ${totalOcr} 张图，回填 ${totalReplaced} 处，失败 ${totalFailed} 张，覆盖 ${targetIndices.length} 道题`)

    return NextResponse.json({
      items,
      ocrCount: totalOcr,
      replacedCount: totalReplaced,
      failedCount: totalFailed,
      itemCount: targetIndices.length,
      message: `已识别 ${totalOcr} 张公式图${totalFailed > 0 ? `（${totalFailed} 张失败保留原图）` : ''}，回填 ${totalReplaced} 处占位到 ${targetIndices.length} 道题`,
    })
  } catch (err) {
    logger.error('[ocr-formulas] error:', err)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
