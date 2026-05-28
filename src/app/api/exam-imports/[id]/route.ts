import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 获取试卷导入详情（含题目列表和生成的同类题）
export async function GET(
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

    const examImport = db.prepare('SELECT * FROM exam_imports WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!examImport || !isOwnedBy(examImport as { owner_teacher_id?: number | null }, scope)) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 })
    }

    const importedQuestions = db.prepare(
      'SELECT * FROM imported_questions WHERE exam_import_id = ? ORDER BY order_index ASC'
    ).all(id)

    const generatedQuestions = db.prepare(
      'SELECT g.*, iq.question_text AS source_question_text FROM generated_similar_questions g LEFT JOIN imported_questions iq ON iq.id = g.source_imported_question_id WHERE g.exam_import_id = ? ORDER BY g.id ASC'
    ).all(id)

    return NextResponse.json({
      ...(examImport as Record<string, unknown>),
      imported_questions: importedQuestions,
      generated_questions: generatedQuestions,
    })
  } catch (error: unknown) {
    return apiError(error, '获取试卷导入详情错误', '获取失败')
  }
}

// DELETE: 删除试卷导入记录及其关联数据
export async function DELETE(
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

    const examImport = db.prepare('SELECT file_path, images_dir, owner_teacher_id FROM exam_imports WHERE id = ?').get(id) as { file_path: string; images_dir: string; owner_teacher_id?: number | null } | undefined
    if (!examImport || !isOwnedBy(examImport, scope)) {
      return NextResponse.json({ error: '记录不存在' }, { status: 404 })
    }

    // 删除关联数据（由于外键级联，但显式删除更安全）
    db.prepare('DELETE FROM generated_similar_questions WHERE exam_import_id = ?').run(id)
    db.prepare('DELETE FROM imported_questions WHERE exam_import_id = ?').run(id)

    const fs = await import('fs')
    const path = await import('path')

    // 删除上传的原始文件
    if (examImport.file_path) {
      const fullPath = path.join(process.cwd(), examImport.file_path)
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath)
      }
    }

    // 删除图片目录
    if (examImport.images_dir) {
      const imgDir = path.join(process.cwd(), examImport.images_dir)
      if (fs.existsSync(imgDir)) {
        fs.rmSync(path.dirname(imgDir), { recursive: true, force: true })
      }
    }

    db.prepare('DELETE FROM exam_imports WHERE id = ?').run(id)

    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除试卷导入错误', '删除失败')
  }
}
