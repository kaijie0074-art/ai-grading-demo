import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { buildAnswerSheetScanPrompt } from '@/lib/prompts'
import { parseAIJson } from '@/lib/ai'
import { friendlyAIError } from '@/lib/ai-error'
import { getAnthropicClient, getOpenAIClient } from '@/lib/ai-client'
import { takeUploadFile } from '@/lib/upload'
import {
  expandQuestions,
  compareAnswer,
  type AnswerSheetConfig,
  type AnswerSheetQuestion,
  type AnswerSheetStudent,
} from '@/lib/answer-sheet'

interface ScanAIResult {
  qr_payload?: string | null
  answers?: Record<string, string>
  low_confidence?: number[]
}

interface AnswerSheetRow {
  id: number
  template_id: string
  paper_name: string
  config_json: string
  owner_teacher_id: number | null
}

/** 把题目结构描述成一段简短文字给 vision AI */
function buildStructureDesc(items: AnswerSheetQuestion[]): string {
  // 按相邻同题型合并 -> 例如 "1-6 单选(A-D)，7-18 填空"
  const parts: string[] = []
  let cur: { type: string; from: number; to: number; opts: string } | null = null
  const typeName = (t: string) => ({
    single_choice: '单选',
    multi_choice: '多选',
    judge: '判断对错',
    fill_blank: '填空',
  }[t] || t)
  for (const q of items) {
    const opts = q.options.length > 0 ? `(${q.options.join('/')})` : ''
    const sig = `${q.type}|${opts}`
    if (cur && `${cur.type}|${cur.opts}` === sig && q.no === cur.to + 1) {
      cur.to = q.no
    } else {
      if (cur) parts.push(formatPart(cur, typeName))
      cur = { type: q.type, from: q.no, to: q.no, opts }
    }
  }
  if (cur) parts.push(formatPart(cur, typeName))
  return parts.join('；')
}
function formatPart(p: { type: string; from: number; to: number; opts: string }, typeName: (t: string) => string): string {
  return `${p.from}-${p.to} ${typeName(p.type)}${p.opts}`
}

// compareAnswer 已迁移到 src/lib/answer-sheet.ts 复用

/**
 * 把 PDF 首页转成 PNG。按部署环境可用性依次尝试：
 *   pdftoppm（poppler-utils，多数 Linux 服务器自带或一行可装） → sips（macOS 自带）
 * 用 execFileSync（argv 形式）调用，不经 shell，无命令注入风险。
 * 取代原先硬编码的 macOS-only `sips` shell 字符串拼接。
 */
async function convertPdfFirstPageToPng(pdfPath: string, pngPath: string): Promise<void> {
  const { execFileSync } = await import('child_process')
  const prefix = pngPath.replace(/\.png$/i, '')
  const tries: Array<{ cmd: string; args: string[] }> = [
    { cmd: 'pdftoppm', args: ['-png', '-singlefile', '-r', '150', pdfPath, prefix] },
    { cmd: 'sips', args: ['-s', 'format', 'png', pdfPath, '--out', pngPath] },
  ]
  for (const t of tries) {
    try {
      execFileSync(t.cmd, t.args, { timeout: 20000, stdio: 'ignore' })
      if (fs.existsSync(pngPath)) return
    } catch { /* 该工具不存在或转换失败，尝试下一个 */ }
  }
  throw new Error('服务器缺少 PDF 转换工具（需 poppler-utils 的 pdftoppm，或 macOS 的 sips）；可改为上传图片')
}

/**
 * 调用 vision AI。
 * 优先级：
 *   1. ANTHROPIC_VISION_BASE_URL + ANTHROPIC_VISION_MODEL（用 OpenAI 兼容格式）
 *   2. 退回 ANTHROPIC_BASE_URL / ANTHROPIC_MODEL（主模型，多数不支持图，可能 404）
 */
async function callVisionAI(prompt: string, imageBase64: string, mimeType: string): Promise<ScanAIResult> {
  const visionBaseURL = process.env.ANTHROPIC_VISION_BASE_URL
    || (process.env.ANTHROPIC_BASE_URL || '').replace(/\/anthropic\/?$/, '')
    || ''
  const visionModel = process.env.ANTHROPIC_VISION_MODEL || process.env.ANTHROPIC_MODEL || 'gpt-4o'

  const openai = await getOpenAIClient({ baseURL: visionBaseURL })
  const completion = await openai.chat.completions.create({
    model: visionModel,
    messages: [
      { role: 'system', content: '你是一位严谨的答题卡识别助手，严格按 JSON 输出，不要 markdown 包裹。' },
      {
        role: 'user',
        content: [
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBase64}` } } as any,
          { type: 'text', text: prompt },
        ],
      },
    ],
    temperature: 0,
    max_tokens: 4000,
  })
  const content = completion.choices[0]?.message?.content
  if (!content) throw new Error('AI 返回内容为空')
  return parseAIJson<ScanAIResult>(content)
}

// AI 路由可能跑较久（解析 / 批量生成），放宽函数执行上限，避免被平台默认超时（10~60s）掐断
export const maxDuration = 300

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT * FROM answer_sheets WHERE id = ?`).get(params.id) as AnswerSheetRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
  }

  let config: AnswerSheetConfig
  try { config = JSON.parse(row.config_json) } catch {
    return NextResponse.json({ error: '答题卡配置损坏' }, { status: 500 })
  }

  let imageBase64 = ''
  let mimeType = 'image/png'
  let savedPhotoPath = ''
  try {
    const formData = await req.formData()
    const up = takeUploadFile(formData)
    if (!up.ok) return up.res
    const file = up.file

    const fileType = file.type || ''
    const fileNameLower = (file.name || '').toLowerCase()
    const isImage = /^image\//.test(fileType)
    const isPDF = fileType === 'application/pdf' || fileNameLower.endsWith('.pdf')
    if (!isImage && !isPDF) {
      return NextResponse.json({ error: '请上传图片或 PDF' }, { status: 400 })
    }

    const dir = path.join(process.cwd(), 'public', 'uploads', 'sheet_scans')
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
    const ts = Date.now()

    const bytes = Buffer.from(await file.arrayBuffer())

    if (isPDF) {
      // PDF 首页转 PNG（跨平台：pdftoppm / sips，见 convertPdfFirstPageToPng）
      const pdfTmp = path.join(dir, `_tmp_${row.template_id}_${ts}.pdf`)
      const pngOut = path.join(dir, `${row.template_id}_${ts}.png`)
      fs.writeFileSync(pdfTmp, bytes)
      try {
        await convertPdfFirstPageToPng(pdfTmp, pngOut)
      } catch (err) {
        try { fs.unlinkSync(pdfTmp) } catch { /* ignore */ }
        return NextResponse.json({
          error: (err instanceof Error ? err.message : 'PDF 转换失败') + '（请尝试上传 PNG/JPG）',
        }, { status: 500 })
      }
      try { fs.unlinkSync(pdfTmp) } catch { /* ignore */ }
      mimeType = 'image/png'
      imageBase64 = fs.readFileSync(pngOut).toString('base64')
      savedPhotoPath = `/uploads/sheet_scans/${path.basename(pngOut)}`
    } else {
      // 普通图片
      mimeType = fileType || 'image/png'
      imageBase64 = bytes.toString('base64')
      const ext = mimeType.split('/')[1]?.replace('jpeg', 'jpg') || 'png'
      const outName = `${row.template_id}_${ts}.${ext}`
      fs.writeFileSync(path.join(dir, outName), bytes)
      savedPhotoPath = `/uploads/sheet_scans/${outName}`
    }
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : '读取图片失败' }, { status: 500 })
  }

  // 识别
  const expanded = expandQuestions(config)
  const structureDesc = buildStructureDesc(expanded)
  const prompt = buildAnswerSheetScanPrompt(structureDesc, expanded.length)

  let aiResult: ScanAIResult
  try {
    aiResult = await callVisionAI(prompt, imageBase64, mimeType)
  } catch (err) {
    // 失败也存一条 scan 记录，方便排查
    db.prepare(`
      INSERT INTO answer_sheet_scans (answer_sheet_id, photo_path, recognized_answers, score, total, status, error_message, owner_teacher_id)
      VALUES (?, ?, ?, 0, ?, 'failed', ?, ?)
    `).run(row.id, savedPhotoPath, '{}', expanded.length, err instanceof Error ? err.message : 'AI 调用失败', scope.teacherId)
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }

  // 比对答案
  const correct = config.correct_answers || {}
  const answers = aiResult.answers || {}
  let score = 0
  let gradable = 0
  const perQuestion: Array<{ no: number; type: string; student: string; correct: string; is_correct: boolean | null }> = []
  for (const q of expanded) {
    const student = (answers[String(q.no)] || '').trim()
    const ref = (correct[q.no] || '').trim()
    let ok: boolean | null = null
    if (ref) {
      gradable++
      ok = compareAnswer(q.type, ref, student)
      if (ok) score++
    }
    perQuestion.push({ no: q.no, type: q.type, student, correct: ref, is_correct: ok })
  }

  // 从 QR 解码识别学生
  let studentId: number | null = null
  let studentName: string | null = null
  try {
    if (aiResult.qr_payload) {
      const decoded = JSON.parse(aiResult.qr_payload) as { student_id?: number; template_id?: string }
      if (typeof decoded.student_id === 'number') {
        const students: AnswerSheetStudent[] = config.students || []
        const matched = students.find(s => s.id === decoded.student_id)
        if (matched) {
          studentId = matched.id
          studentName = matched.name
        }
      }
    }
  } catch { /* ignore */ }

  // #7：持久化逐题批改明细，让扫描历史记录自包含、可被直接渲染（含 QR 匹配到的学生）
  // item 6：同时持久化低置信度题号，供后续人工订正定位
  const lowConfidence = aiResult.low_confidence || []

  // Bug 4 (W2)：重复扫描去重——同 (answer_sheet_id, student_id) 已存在成功记录时，
  // 采用"覆盖"语义（删旧→插新），避免班级统计因重复 done 行翻倍。
  // 同时顺手清理同学生残留的 pending/failed 记录，防止历史视图污染。
  // student_id 为 null 时（QR 解码失败）不去重——无法判断身份归属，保留每张待人工标注。
  //
  // 严重 #3 (Wave4 X2)：DELETE + INSERT 必须事务包裹，否则一旦 INSERT 失败，旧 done 扫描已被永久丢弃。
  // 图片 unlink 必须放到 commit 之后，事务回滚时文件还在；photo_path 收集放在事务内拿到的快照。
  const selectPrevDone = db.prepare(`
    SELECT id, photo_path FROM answer_sheet_scans
    WHERE answer_sheet_id = ? AND student_id = ? AND status = 'done'
  `)
  const deletePrev = db.prepare(`
    DELETE FROM answer_sheet_scans
    WHERE answer_sheet_id = ? AND student_id = ? AND status IN ('done', 'failed', 'pending')
  `)
  const insertScan = db.prepare(`
    INSERT INTO answer_sheet_scans (answer_sheet_id, student_id, student_name, photo_path, qr_decoded, recognized_answers, per_question_json, low_confidence_json, score, total, status, owner_teacher_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'done', ?)
  `)

  const persistScan = db.transaction((): { lastInsertRowid: number | bigint; replacedPrev: { id: number; photo_path: string }[] } => {
    const replaced: { id: number; photo_path: string }[] = []
    if (studentId != null) {
      const prevDone = selectPrevDone.all(row.id, studentId) as { id: number; photo_path: string }[]
      for (const p of prevDone) replaced.push(p)
      deletePrev.run(row.id, studentId)
    }
    const res = insertScan.run(
      row.id,
      studentId,
      studentName,
      savedPhotoPath,
      aiResult.qr_payload || null,
      JSON.stringify(answers),
      JSON.stringify(perQuestion),
      JSON.stringify(lowConfidence),
      score,
      gradable,
      scope.teacherId,
    )
    return { lastInsertRowid: res.lastInsertRowid, replacedPrev: replaced }
  })

  const { lastInsertRowid, replacedPrev } = persistScan()
  const info = { lastInsertRowid }

  // commit 成功后再清理被替换的旧图片（best-effort）。
  // 关键：必须在 transaction 返回之后执行——若事务因 INSERT 失败回滚，
  // 旧 scan 行还在数据库里，文件也必须保留，否则数据 / 文件不一致。
  // 同时只在新旧 photo_path 不同的时候删，避免误删新文件。
  for (const p of replacedPrev) {
    if (!p.photo_path || p.photo_path === savedPhotoPath) continue
    try {
      const abs = path.join(process.cwd(), 'public', p.photo_path.replace(/^\//, ''))
      if (fs.existsSync(abs)) fs.unlinkSync(abs)
    } catch { /* ignore */ }
  }

  return NextResponse.json({
    id: info.lastInsertRowid,
    photo_path: savedPhotoPath,
    qr_decoded: aiResult.qr_payload || null,
    student: studentName ? { id: studentId, name: studentName } : null,
    answers,
    low_confidence: lowConfidence,
    score,
    gradable,
    total: expanded.length,
    per_question: perQuestion,
    // Bug 4 (W2)：前端可据此提示"已覆盖该学生上次扫描"
    replaced_previous: replacedPrev.length > 0,
    replaced_count: replacedPrev.length,
  })
}

// GET：返回该答题卡的扫描历史
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT owner_teacher_id FROM answer_sheets WHERE id = ?`).get(params.id) as { owner_teacher_id?: number | null } | undefined
  if (!row || !isOwnedBy(row, scope)) {
    return NextResponse.json({ error: '答题卡不存在' }, { status: 404 })
  }
  const scans = db.prepare(`
    SELECT id, student_id, student_name, photo_path, score, total, status, created_at
    FROM answer_sheet_scans
    WHERE answer_sheet_id = ?
    ORDER BY created_at DESC
  `).all(params.id)
  return NextResponse.json(scans)
}
