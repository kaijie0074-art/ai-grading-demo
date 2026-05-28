import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { friendlyAIError } from '@/lib/ai-error'
import { inferEquationsForExam } from '@/lib/infer-equations'
import { logger } from '@/lib/logger'

// POST: 用 AI 推断 [公式N] 占位符的实际内容
// 实现已抽到 @/lib/infer-equations 中，本路由仅作为 HTTP 入口，
// parse 路由也可在解析前直接调用 inferEquationsForExam，避免重复代码与 HTTP 自调。
export async function POST(
  _request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    if (isNaN(id)) {
      return NextResponse.json({ error: '无效的 ID' }, { status: 400 })
    }

    const examImport = db.prepare('SELECT id, raw_text, owner_teacher_id FROM exam_imports WHERE id = ?').get(id) as { id: number; raw_text: string; owner_teacher_id?: number | null } | undefined
    if (!examImport || !isOwnedBy(examImport, scope)) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 })
    }
    if (!examImport.raw_text || !examImport.raw_text.includes('[公式')) {
      return NextResponse.json({ error: '没有需要推断的公式' }, { status: 400 })
    }

    const { filled, total, formulas } = await inferEquationsForExam(id)

    return NextResponse.json({
      message: `成功推断 ${filled}/${total} 个公式`,
      formulas,
      filled,
      total,
    })
  } catch (error: unknown) {
    logger.error('公式推断错误:', error)
    return NextResponse.json({ error: friendlyAIError(error) }, { status: 500 })
  }
}
