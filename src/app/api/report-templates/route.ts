import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 获取所有模板（owner 隔离；默认模板 is_default=1 对所有 teacher 可见）
export async function GET() {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    let templates: unknown[]
    if (scope.isAdmin) {
      templates = db.prepare('SELECT * FROM report_templates ORDER BY is_default DESC, id ASC').all()
    } else {
      // 教师可见：自己拥有的 + 默认模板（is_default=1，跨教师共享）
      templates = db.prepare(`
        SELECT * FROM report_templates
        WHERE owner_teacher_id = ? OR is_default = 1
        ORDER BY is_default DESC, id ASC
      `).all(scope.teacherId)
    }
    return NextResponse.json(templates)
  } catch (error: unknown) {
    return apiError(error, '获取模板列表错误', '获取失败')
  }
}

// POST: 新增模板
export async function POST(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { name, description, tone, prompt_text } = body as {
      name: string; description?: string; tone?: string; prompt_text: string
    }

    if (!name || !prompt_text) {
      return NextResponse.json({ error: '名称和提示词不能为空' }, { status: 400 })
    }

    const result = db.prepare(`
      INSERT INTO report_templates (name, description, tone, prompt_text, is_default, owner_teacher_id)
      VALUES (?, ?, ?, ?, 0, ?)
    `).run(name, description || '', tone || '', prompt_text, scope.teacherId)

    const template = db.prepare('SELECT * FROM report_templates WHERE id = ?').get(result.lastInsertRowid)
    return NextResponse.json(template, { status: 201 })
  } catch (error: unknown) {
    return apiError(error, '新增模板错误', '新增失败')
  }
}
