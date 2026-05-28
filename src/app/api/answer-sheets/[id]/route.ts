import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import QRCode from 'qrcode'
import { type AnswerSheetConfig } from '@/lib/answer-sheet'

interface AnswerSheetRow {
  id: number
  template_id: string
  paper_name: string
  config_json: string
  layout_version: string
  owner_teacher_id: number | null
  created_at: string
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`
    SELECT * FROM answer_sheets WHERE id = ?
  `).get(params.id) as AnswerSheetRow | undefined

  if (!row || !isOwnedBy(row, scope)) {
    return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
  }

  let config: AnswerSheetConfig
  try { config = JSON.parse(row.config_json) as AnswerSheetConfig } catch {
    return NextResponse.json({ error: '答题卡配置损坏' }, { status: 500 })
  }

  // 生成二维码 data URL
  // - 通用卡：1 个 QR
  // - 按学生卡：N 个 QR（每个学生独立 student_id），通用 QR 作 fallback
  let qrDataUrl: string | null = null
  const qrPerStudent: Record<number, string> = {}
  if (config.show_qr) {
    const baseQr = async (payload: Record<string, unknown>) => QRCode.toDataURL(JSON.stringify(payload), {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 200,
    })
    qrDataUrl = await baseQr({
      template_id: row.template_id,
      paper_name: row.paper_name,
      version: row.layout_version,
    })
    const students = config.students || []
    for (const s of students) {
      qrPerStudent[s.id] = await baseQr({
        template_id: row.template_id,
        paper_name: row.paper_name,
        version: row.layout_version,
        student_id: s.id,
        class_id: config.class_id ?? null,
      })
    }
  }

  return NextResponse.json({
    id: row.id,
    template_id: row.template_id,
    paper_name: row.paper_name,
    layout_version: row.layout_version,
    created_at: row.created_at,
    config,
    qr_data_url: qrDataUrl,
    qr_per_student: qrPerStudent,
  })
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT owner_teacher_id FROM answer_sheets WHERE id = ?`).get(params.id) as { owner_teacher_id: number | null } | undefined
  if (!row || !isOwnedBy(row, scope)) {
    return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
  }
  db.prepare(`DELETE FROM answer_sheets WHERE id = ?`).run(params.id)
  return NextResponse.json({ ok: true })
}
