import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import {
  validateConfig,
  generateTemplateId,
  type AnswerSheetConfig,
} from '@/lib/answer-sheet'

export async function GET(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const url = new URL(req.url)
  const classIdParam = url.searchParams.get('class_id')
  const classIdFilter = classIdParam ? parseInt(classIdParam) : null

  const where: string[] = []
  const params: unknown[] = []
  if (!scope.isAdmin) {
    where.push('owner_teacher_id = ?')
    params.push(scope.teacherId)
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  // 取出全部 + config_json，前端按 class_id 过滤（class_id 存在 JSON 里）
  const rows = db.prepare(`
    SELECT id, template_id, paper_name, layout_version, created_at, config_json
    FROM answer_sheets
    ${whereSql}
    ORDER BY created_at DESC
  `).all(...params) as { id: number; template_id: string; paper_name: string; layout_version: string; created_at: string; config_json: string }[]

  // 注入 class_id（解析 JSON 里的字段）+ scan_count
  const out = rows.map(r => {
    let classId: number | null = null
    let className: string | null = null
    try {
      const cfg = JSON.parse(r.config_json) as { class_id?: number | null; class_name?: string }
      classId = cfg.class_id ?? null
      className = cfg.class_name || null
    } catch { /* ignore */ }
    const scanCnt = db.prepare(`SELECT COUNT(*) AS c FROM answer_sheet_scans WHERE answer_sheet_id = ? AND status = 'done'`).get(r.id) as { c: number }
    return {
      id: r.id,
      template_id: r.template_id,
      paper_name: r.paper_name,
      layout_version: r.layout_version,
      created_at: r.created_at,
      class_id: classId,
      class_name: className,
      scan_count: scanCnt.c,
    }
  })

  const filtered = classIdFilter ? out.filter(r => r.class_id === classIdFilter) : out
  return NextResponse.json(filtered)
}

export async function POST(req: NextRequest) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  try {
    const body = (await req.json()) as Partial<AnswerSheetConfig>
    validateConfig(body)
    const cfg: AnswerSheetConfig = body
    const templateId = generateTemplateId()
    const info = db.prepare(`
      INSERT INTO answer_sheets (template_id, paper_name, config_json, layout_version, owner_teacher_id)
      VALUES (?, ?, ?, 'v1', ?)
    `).run(templateId, cfg.paper_name.trim(), JSON.stringify(cfg), scope.teacherId)
    return NextResponse.json({ id: info.lastInsertRowid, template_id: templateId })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '创建失败' }, { status: 400 })
  }
}
