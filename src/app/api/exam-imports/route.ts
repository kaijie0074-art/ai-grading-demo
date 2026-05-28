import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import path from 'path'
import fs from 'fs'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'
import { logger } from '@/lib/logger'
import { takeUploadFile, safeFileName } from '@/lib/upload'
import { extractTextFromPDF, extractDocxWithMedia } from '@/lib/docx-media'
import { extractTextFromImage, isImageUpload } from '@/lib/vision'

// GET: 列出所有试卷导入记录
export async function GET(request: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    // Group 5 (P1-B): 默认只返回未归档；?include_archived=1 时返回全部
    const includeArchived = request.nextUrl.searchParams.get('include_archived') === '1'
    const where: string[] = []
    const params: unknown[] = []
    if (!includeArchived) where.push('ei.archived = 0')
    if (!scope.isAdmin) {
      where.push('ei.owner_teacher_id = ?')
      params.push(scope.teacherId)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''

    const rows = db.prepare(`
      SELECT ei.*,
        (SELECT COUNT(*) FROM imported_questions iq WHERE iq.exam_import_id = ei.id) AS imported_count,
        (SELECT COUNT(*) FROM generated_similar_questions gq WHERE gq.exam_import_id = ei.id) AS generated_count
      FROM exam_imports ei
      ${whereSql}
      ORDER BY ei.created_at DESC
    `).all(...params)
    return NextResponse.json(rows)
  } catch (error: unknown) {
    return apiError(error, '获取试卷导入列表错误', '获取失败')
  }
}

// POST: 上传试卷文件并提取文本
export async function POST(request: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope
    const formData = await request.formData()
    const up = takeUploadFile(formData)
    if (!up.ok) return up.res
    const file = up.file
    const subject = (formData.get('subject') as string) || ''
    const grade = (formData.get('grade') as string) || ''
    const classId = formData.get('class_id') as string | null
    const className = (formData.get('class_name') as string) || ''
    const note = (formData.get('note') as string) || ''

    if (!file) {
      return NextResponse.json({ error: '请上传文件' }, { status: 400 })
    }
    if (!subject) {
      return NextResponse.json({ error: '请填写科目' }, { status: 400 })
    }

    // 判断文件类型
    const fileName = file.name.toLowerCase()
    let fileType = ''
    if (fileName.endsWith('.pdf')) fileType = 'pdf'
    else if (fileName.endsWith('.docx')) fileType = 'docx'
    else if (isImageUpload(fileName, file.type || '')) fileType = 'image'
    else return NextResponse.json({ error: '仅支持 PDF / Word / 图片' }, { status: 400 })

    // 保存文件到 public/uploads 目录（Next.js 静态服务）
    const uploadsDir = path.join(process.cwd(), 'public', 'uploads')
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true })
    }

    const timestamp = Date.now()
    const savedFileName = `${timestamp}_${safeFileName(file.name)}`
    const filePath = path.join(uploadsDir, savedFileName)

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    fs.writeFileSync(filePath, buffer)

    // 提取文本（PDF / DOCX 抽取统一走 src/lib/docx-media.ts，纯 JS、无 shell-out）
    let rawText = ''
    let imagesHtml = ''
    let imagesDir = ''
    let imagesExtMap = '{}'
    let parseWarnings: string[] = []
    try {
      if (fileType === 'pdf') {
        rawText = await extractTextFromPDF(new Uint8Array(buffer))
      } else if (fileType === 'image') {
        // 图片识别模式：vision 模型转写图片为文本
        rawText = await extractTextFromImage(buffer.toString('base64'), file.type || 'image/png')
      } else if (fileType === 'docx') {
        const docx = await extractDocxWithMedia(buffer, 'exam')
        rawText = docx.rawText
        parseWarnings = docx.warnings || []

        // 构建 images_html：把 [图片N] 占位符转 <img>，[公式N] 转黄色 chip。
        // 公式转换失败（eqMap 里没有）也仍渲染成 chip，与旧行为一致。
        const eqChip =
          '<span style="display:inline-block;padding:1px 4px;background:#fef3c7;border:1px solid #f59e0b;border-radius:3px;font-size:11px;color:#92400e;">公式</span>'
        if (docx.imagesBaseUrl) {
          imagesHtml = rawText
            .replace(/\[图片(\d+)\]/g, (_, num) => {
              const ext = docx.imgExtMap[parseInt(num)] || 'png'
              return `<img src="${docx.imagesBaseUrl}/img_${num}.${ext}" style="max-width:100%;height:auto;" />`
            })
            .replace(/\[公式(\d+)\]/g, eqChip)
          imagesDir = `public${docx.imagesBaseUrl}`
          // 把 imgExtMap 序列化进 DB，后续 QuestionPicker 选题、题卡渲染时拿来定位实际扩展名（jpg/jpeg/png）
          imagesExtMap = JSON.stringify(docx.imgExtMap || {})
        } else {
          imagesHtml = rawText.replace(/\[公式(\d+)\]/g, eqChip)
        }
      }
    } catch (parseErr) {
      logger.error('文件解析错误:', parseErr)
      // 把 docx-media 抛出的具体原因透出去（"公式数量超出本地处理上限"、"DOCX 解析整体超时" 等）。
      // 否则用户只看到"文件解析失败，可能是扫描版 PDF 或格式不兼容"，运营/老师根本无法判断该拆文档还是换文件。
      const detailMsg = parseErr instanceof Error && parseErr.message
        ? parseErr.message
        : '文件解析失败，可能是扫描版 PDF 或格式不兼容'
      // 保存记录但标记为解析失败
      const insertResult = db.prepare(`
        INSERT INTO exam_imports (file_name, file_type, file_path, subject, grade, class_id, class_name, raw_text, status, error_message, owner_teacher_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'parse_failed', ?, ?)
      `).run(
        file.name, fileType, `public/uploads/${savedFileName}`, subject, grade,
        classId ? parseInt(classId) : null, className, '',
        detailMsg,
        scope.teacherId
      )
      return NextResponse.json({ id: insertResult.lastInsertRowid, error: detailMsg }, { status: 400 })
    }

    // 检查提取的文本
    let status = 'uploaded'
    let errorMessage = ''
    if (!rawText || rawText.trim().length === 0) {
      status = 'parse_failed'
      errorMessage = '未能从文件中提取到文本，可能是扫描版 PDF，请尝试上传文字版文件'
    }

    // 保存到数据库
    const insertResult = db.prepare(`
      INSERT INTO exam_imports (file_name, file_type, file_path, subject, grade, class_id, class_name, raw_text, status, error_message, note, images_html, images_dir, images_ext_map, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      file.name, fileType, `public/uploads/${savedFileName}`, subject, grade,
      classId ? parseInt(classId) : null, className, rawText, status, errorMessage, note, imagesHtml, imagesDir, imagesExtMap,
      scope.teacherId
    )

    return NextResponse.json({
      id: insertResult.lastInsertRowid,
      status,
      warnings: parseWarnings,
      message: status === 'uploaded' ? '文件上传成功' : errorMessage
    })
  } catch (error: unknown) {
    return apiError(error, '试卷上传错误', '上传失败')
  }
}
