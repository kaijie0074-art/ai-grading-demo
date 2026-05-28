import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { promisify } from 'util'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { sanitizeItem, type LessonPrepItem, type SimilarQuestion } from '@/lib/lesson-prep'
import { Document, Packer, Paragraph, TextRun, AlignmentType, HeadingLevel } from 'docx'
import { buildDetailedSimilarExplanationPrompt } from '@/lib/prompts'
import { callAIText } from '@/lib/ai'
import { sanitizeFormulaPlaceholders } from '@/lib/sanitize-formula'
import { analyzeQuestionFragmentation } from '@/lib/question-quality'
import { mapLimit } from '@/lib/concurrency'
import { logger } from '@/lib/logger'

interface DBRow {
  id: number
  paper_name: string
  items_json: string
  owner_teacher_id: number | null
}

const execFileAsync = promisify(execFile)

// soffice 用于 docx → pdf，复用 docx-media.ts 已经枚举过的路径
const SOFFICE_CANDIDATE_PATHS = [
  '/opt/homebrew/bin/soffice',
  '/usr/local/bin/soffice',
  '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  '/usr/bin/soffice',
]
function resolveSoffice(): string | null {
  for (const p of SOFFICE_CANDIDATE_PATHS) if (fs.existsSync(p)) return p
  return null
}

// 教师版可能要并发跑 AI 升级老解析（10 道题 × 5s ÷ 3 并发 ≈ 17s），放宽超时
export const maxDuration = 300

const TEACHER_MODE_CONCURRENCY = 3
// 解析字数低于此阈值视为"非常短的老解析"才升级（新 prompt 输出 50-80 字本身够用）
const SHORT_EXPLANATION_THRESHOLD = 30

/**
 * GET /api/lesson-preps/[id]/export-similar?format=docx|pdf&mode=student|teacher
 *
 * 把当前备课里所有重点题的同类题打包成 Word 或 PDF 下载：
 *   - mode=student（默认）：只含题面 + 选项，无答案无解析，给学生打印
 *   - mode=teacher：每组开头附原题备课信息（讲解重点 / 易错点 / 思路 / AI 深度解析）；
 *                   每道同类题附【答案】 + 【详细分步解析】
 *
 * 教师版兼容老数据：发现 explanation 字数 < {SHORT_EXPLANATION_THRESHOLD} 的，
 * 实时调 AI 升级到详细分步版（150-300 字），并缓存回 items_json 避免下次重复消耗。
 *
 * 实现：
 *   - Word: 用 `docx` 库直接生成 .docx 二进制（原生中文，无需额外字体）
 *   - PDF:  docx 生成后通过 LibreOffice headless 转 PDF（与公式提取共用 soffice 路径）
 */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope

  const row = db.prepare(`SELECT id, paper_name, items_json, owner_teacher_id FROM lesson_preps WHERE id = ?`).get(params.id) as DBRow | undefined
  if (!row || !isOwnedBy(row as { owner_teacher_id?: number | null }, scope)) {
    return NextResponse.json({ error: '备课不存在' }, { status: 404 })
  }

  const format = (req.nextUrl.searchParams.get('format') || 'docx').toLowerCase()
  if (format !== 'docx' && format !== 'pdf') {
    return NextResponse.json({ error: 'format 必须是 docx 或 pdf' }, { status: 400 })
  }
  const mode = (req.nextUrl.searchParams.get('mode') || 'student').toLowerCase()
  if (mode !== 'student' && mode !== 'teacher') {
    return NextResponse.json({ error: 'mode 必须是 student 或 teacher' }, { status: 400 })
  }

  let items: LessonPrepItem[] = []
  try { items = JSON.parse(row.items_json) } catch { /* ignore */ }
  // 保留原 idx 便于回写：sanitize 后过滤
  const keyEntries = items
    .map((it, idx) => ({ it: sanitizeItem(it), idx }))
    .filter((e): e is { it: LessonPrepItem; idx: number } =>
      e.it !== null && !!e.it.is_key && Array.isArray(e.it.similar_questions) && e.it.similar_questions.length > 0,
    )

  if (keyEntries.length === 0) {
    return NextResponse.json({ error: '没有可导出的同类题——请先在重点题上生成同类题' }, { status: 400 })
  }

  // ===== 教师版补丁：把字数 < 阈值的旧 explanation 调 AI 升级为详细分步版 =====
  if (mode === 'teacher') {
    type UpgradeTask = { keyIdx: number; sqIdx: number; sq: SimilarQuestion; kp: string }
    const needsUpgrade: UpgradeTask[] = []
    for (const { it, idx: keyIdx } of keyEntries) {
      for (const [sqIdx, sq] of (it.similar_questions || []).entries()) {
        const expLen = (sq.explanation || '').length
        if (expLen < SHORT_EXPLANATION_THRESHOLD) {
          // 同类题本身一般没 markdown image（AI 生成时已纯文字），不易碎片化；
          // 但保险起见也跑一次检测，避免对残缺题面调 AI 浪费 token
          const frag = analyzeQuestionFragmentation(sq.question_text)
          if (frag.isFragmented) {
            logger.info(`[export-similar] 跳过碎片化同类题升级 (keyIdx=${keyIdx} sqIdx=${sqIdx})`)
            continue
          }
          needsUpgrade.push({ keyIdx, sqIdx, sq, kp: it.knowledge_point || '' })
        }
      }
    }
    if (needsUpgrade.length > 0) {
      logger.info(`[export-similar] 教师版补丁：${needsUpgrade.length} 道题需要升级详细解析`)
      // 渐进式写库：每完成一道就更新一次 items_json，避免 client timeout 时全部进度丢失。
      // 频繁 UPDATE 不会太重（sqlite + 单进程），换来"可恢复性"——下次导出能接着补剩下的。
      const writeBack = () => {
        try {
          db.prepare(`UPDATE lesson_preps SET items_json = ?, updated_at = datetime('now','localtime') WHERE id = ?`)
            .run(JSON.stringify(items), row.id)
        } catch (e) {
          logger.warn(`[export-similar] 写库失败（不阻塞）: ${e instanceof Error ? e.message : String(e)}`)
        }
      }
      let completed = 0
      await mapLimit(needsUpgrade, TEACHER_MODE_CONCURRENCY, async (t) => {
        try {
          const detailed = await callAIText({
            prompt: buildDetailedSimilarExplanationPrompt({
              question_text: t.sq.question_text,
              options: t.sq.options,
              standard_answer: t.sq.standard_answer,
              knowledge_point: t.kp,
              question_type: t.sq.question_type,
            }),
            system: '你是一位严谨的初中数学老师，输出纯文本详细分步解析。',
            maxTokens: 1200,
            temperature: 0.3,
          })
          t.sq.explanation = sanitizeFormulaPlaceholders(detailed.trim())
          // 同时写回 items（同一对象引用）
          const targetItem = items[t.keyIdx]
          if (targetItem && targetItem.similar_questions && targetItem.similar_questions[t.sqIdx]) {
            targetItem.similar_questions[t.sqIdx] = t.sq
          }
        } catch (e) {
          logger.warn(`[export-similar] 解析升级失败 (keyIdx=${t.keyIdx} sqIdx=${t.sqIdx}): ${e instanceof Error ? e.message : String(e)}`)
          // 失败时保留原简短解析，不阻塞导出
        }
        // 渐进写库（每道完成立刻写）
        completed++
        writeBack()
      })
      logger.info(`[export-similar] 教师版补丁完成：${completed}/${needsUpgrade.length}`)
    }
  }

  // ===== 构造段落树 =====
  const isTeacher = mode === 'teacher'
  const paragraphs: Paragraph[] = []
  paragraphs.push(new Paragraph({
    heading: HeadingLevel.HEADING_1,
    alignment: AlignmentType.CENTER,
    children: [new TextRun({ text: `${row.paper_name || '备课'} · 同类题${isTeacher ? '解析' : '练习'}${isTeacher ? '（教师版）' : ''}`, bold: true, size: 32 })],
  }))
  paragraphs.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    children: [new TextRun({
      text: isTeacher
        ? `共 ${keyEntries.length} 道原题配套同类题，附详细分步解析 · 仅供教师使用`
        : `共 ${keyEntries.length} 道原题配套同类题`,
      color: '888888',
      size: 18,
    })],
  }))
  paragraphs.push(new Paragraph({ children: [new TextRun({ text: '' })] }))

  // 题面里的 markdown image `![公式](url)` 在 Word 里没法直接渲染图片（要 fetch 转嵌入）：
  //  - 学生版：替成 `___`（填空占位，学生在课堂看到的位置）
  //  - 教师版：替成 `[公式]`（教师知道这里原本有公式图，可对照原备课页面看）
  const placeholder = isTeacher ? '[公式]' : '___'
  const stripMdImage = (s: string) => s.replace(/!\[[^\]]*\]\([^)]+\)/g, placeholder)

  let globalQNum = 1
  keyEntries.forEach(({ it: item }, keyIdx) => {
    // 原题分组小标题
    paragraphs.push(new Paragraph({
      heading: HeadingLevel.HEADING_2,
      children: [new TextRun({ text: `【第 ${keyIdx + 1} 组】配套同类题（原考点：${item.knowledge_point || '—'}）`, bold: true, size: 24 })],
    }))

    // 教师版：插入原题备课信息
    if (isTeacher) {
      paragraphs.push(new Paragraph({
        children: [new TextRun({ text: `原题：${stripMdImage(item.question_text).slice(0, 200)}${item.question_text.length > 200 ? '...' : ''}`, color: '555555', size: 20 })],
      }))
      paragraphs.push(new Paragraph({ children: [new TextRun({ text: '' })] }))

      if (item.teaching_focus) {
        paragraphs.push(new Paragraph({
          children: [
            new TextRun({ text: '📋 讲解重点：', bold: true, color: '8B5CF6' }),
            new TextRun({ text: stripMdImage(item.teaching_focus) }),
          ],
        }))
      }
      if (item.common_mistakes && item.common_mistakes.length > 0) {
        paragraphs.push(new Paragraph({
          children: [
            new TextRun({ text: '⚠️ 学生易错点：', bold: true, color: 'DC2626' }),
            new TextRun({ text: item.common_mistakes.map(stripMdImage).join('；') }),
          ],
        }))
      }
      if (item.suggested_approach) {
        paragraphs.push(new Paragraph({
          children: [
            new TextRun({ text: '💡 建议讲解思路：', bold: true, color: '0891B2' }),
            new TextRun({ text: stripMdImage(item.suggested_approach) }),
          ],
        }))
      }
      if (item.deep_analysis) {
        paragraphs.push(new Paragraph({ children: [new TextRun({ text: '✨ AI 深度解析：', bold: true, color: '8B5CF6' })] }))
        // deep_analysis 可能多行，按 \n 拆段
        for (const line of stripMdImage(item.deep_analysis).split(/\n+/)) {
          if (line.trim()) paragraphs.push(new Paragraph({ children: [new TextRun({ text: line })] }))
        }
      }
      paragraphs.push(new Paragraph({ children: [new TextRun({ text: '— — 配套同类题 — —', color: '888888' })] }))
    }
    paragraphs.push(new Paragraph({ children: [new TextRun({ text: '' })] }))

    for (const sq of item.similar_questions || []) {
      const cleanText = stripMdImage(sq.question_text)
      paragraphs.push(new Paragraph({
        children: [new TextRun({ text: `${globalQNum}. ${cleanText}`, bold: isTeacher })],
      }))
      if (sq.question_type === 'choice' && sq.options.length > 0) {
        for (const [oi, opt] of sq.options.entries()) {
          paragraphs.push(new Paragraph({
            children: [new TextRun({ text: `    ${String.fromCharCode(65 + oi)}. ${opt}` })],
          }))
        }
      }
      // 教师版：附答案 + 详细解析
      if (isTeacher) {
        paragraphs.push(new Paragraph({
          children: [
            new TextRun({ text: '【答案】', bold: true, color: '059669' }),
            new TextRun({ text: sq.standard_answer || '—' }),
          ],
        }))
        if (sq.explanation) {
          paragraphs.push(new Paragraph({
            children: [new TextRun({ text: '【解析】', bold: true, color: '8B5CF6' })],
          }))
          // explanation 通常含 "1）" "2）" 多步骤，按 \n 拆段
          for (const line of sq.explanation.split(/\n+/)) {
            if (line.trim()) paragraphs.push(new Paragraph({ children: [new TextRun({ text: line })] }))
          }
        }
      }
      paragraphs.push(new Paragraph({ children: [new TextRun({ text: '' })] }))
      globalQNum++
    }
  })

  const doc = new Document({
    creator: '砺学 · 教培辅助系统',
    description: '同类题导出',
    sections: [{ properties: {}, children: paragraphs }],
  })

  let docxBuffer: Buffer
  try {
    docxBuffer = await Packer.toBuffer(doc)
  } catch (e) {
    logger.error('docx 生成失败:', e)
    return NextResponse.json({ error: '文件生成失败' }, { status: 500 })
  }

  const safeName = (row.paper_name || 'lesson').replace(/[/\\?%*:|"<>]/g, '_').slice(0, 80)
  const filename = `${safeName}-同类题${isTeacher ? '-教师版' : ''}.${format}`

  if (format === 'docx') {
    // Content-Disposition 头不能含非 ASCII；fallback ASCII 名 + RFC 5987 filename* 走 UTF-8
    const encoded = encodeURIComponent(filename)
    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'Content-Disposition': `attachment; filename="similar-questions.docx"; filename*=UTF-8''${encoded}`,
        'Content-Length': String(docxBuffer.length),
      },
    })
  }

  // PDF: docx → soffice convert
  const soffice = resolveSoffice()
  if (!soffice) {
    return NextResponse.json({ error: '服务器未安装 LibreOffice，无法导出 PDF。请改用"导出 Word"。' }, { status: 500 })
  }
  const tmpDir = path.join(os.tmpdir(), `export-${crypto.randomUUID()}`)
  fs.mkdirSync(tmpDir, { recursive: true })
  const inDocx = path.join(tmpDir, 'in.docx')
  try {
    fs.writeFileSync(inDocx, docxBuffer)
    await execFileAsync(soffice, ['--headless', '--convert-to', 'pdf', '--outdir', tmpDir, inDocx], {
      timeout: 60_000,
      maxBuffer: 8 * 1024 * 1024,
    })
    const outPdf = path.join(tmpDir, 'in.pdf')
    if (!fs.existsSync(outPdf)) {
      throw new Error('soffice 跑完但没生成 PDF')
    }
    const pdfBuffer = fs.readFileSync(outPdf)
    const encoded = encodeURIComponent(filename)
    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="similar-questions.pdf"; filename*=UTF-8''${encoded}`,
        'Content-Length': String(pdfBuffer.length),
      },
    })
  } catch (e) {
    logger.error('docx → pdf 转换失败:', e)
    return NextResponse.json({ error: 'PDF 转换失败，请改用"导出 Word"' }, { status: 500 })
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}
