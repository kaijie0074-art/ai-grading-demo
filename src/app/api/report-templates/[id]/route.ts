import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, isOwnedBy } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

/**
 * report_templates 的特殊规则：
 *  - is_default=1 的默认模板对所有 teacher 可读，但只有 admin 能改/删/切换默认
 *  - 自有模板（owner = 当前 teacher）可读可改可删
 */
function canRead(row: { owner_teacher_id?: number | null; is_default?: number } | undefined, scope: { teacherId: number; isAdmin: boolean }) {
  if (!row) return false
  if (scope.isAdmin) return true
  if (row.is_default === 1) return true
  return row.owner_teacher_id === scope.teacherId
}
function canWrite(row: { owner_teacher_id?: number | null; is_default?: number } | undefined, scope: { teacherId: number; isAdmin: boolean }) {
  if (!row) return false
  if (scope.isAdmin) return true
  // 默认模板：只允许 admin 修改
  if (row.is_default === 1) return false
  return row.owner_teacher_id === scope.teacherId
}

// GET: 获取单个模板
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const template = db.prepare('SELECT * FROM report_templates WHERE id = ?').get(params.id) as Record<string, unknown> | undefined
    if (!canRead(template as { owner_teacher_id?: number | null; is_default?: number } | undefined, scope)) {
      return NextResponse.json({ error: '模板不存在' }, { status: 404 })
    }
    return NextResponse.json(template)
  } catch (error: unknown) {
    return apiError(error, '获取模板失败', '获取失败')
  }
}

// PUT: 更新模板 / 设置默认
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    const body = await req.json()
    const template = db.prepare('SELECT * FROM report_templates WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!canRead(template as { owner_teacher_id?: number | null; is_default?: number } | undefined, scope)) {
      return NextResponse.json({ error: '模板不存在' }, { status: 404 })
    }

    // 设置默认：仅 admin
    if (body.set_default === true) {
      if (!scope.isAdmin) {
        return NextResponse.json({ error: '仅管理员可设置默认模板' }, { status: 403 })
      }
      db.prepare('UPDATE report_templates SET is_default = 0').run()
      db.prepare('UPDATE report_templates SET is_default = 1, updated_at = datetime(\'now\', \'localtime\') WHERE id = ?').run(id)
      const updated = db.prepare('SELECT * FROM report_templates WHERE id = ?').get(id)
      return NextResponse.json(updated)
    }

    // 内容更新：必须有写权限
    if (!canWrite(template as { owner_teacher_id?: number | null; is_default?: number } | undefined, scope)) {
      return NextResponse.json({ error: '无权修改此模板' }, { status: 403 })
    }

    const { name, description, tone, prompt_text } = body as {
      name?: string; description?: string; tone?: string; prompt_text?: string
    }

    db.prepare(`
      UPDATE report_templates SET
        name = COALESCE(?, name),
        description = COALESCE(?, description),
        tone = COALESCE(?, tone),
        prompt_text = COALESCE(?, prompt_text),
        updated_at = datetime('now', 'localtime')
      WHERE id = ?
    `).run(name || null, description || null, tone || null, prompt_text || null, id)

    const updated = db.prepare('SELECT * FROM report_templates WHERE id = ?').get(id)
    return NextResponse.json(updated)
  } catch (error: unknown) {
    return apiError(error, '更新模板失败', '更新失败')
  }
}

// DELETE: 删除模板
export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const id = parseInt(params.id)
    const template = db.prepare('SELECT * FROM report_templates WHERE id = ?').get(id) as Record<string, unknown> | undefined
    if (!canRead(template as { owner_teacher_id?: number | null; is_default?: number } | undefined, scope)) {
      return NextResponse.json({ error: '模板不存在' }, { status: 404 })
    }
    if (template?.is_default === 1) {
      return NextResponse.json({ error: '默认模板不能删除' }, { status: 400 })
    }
    if (!canWrite(template as { owner_teacher_id?: number | null; is_default?: number } | undefined, scope)) {
      return NextResponse.json({ error: '无权删除此模板' }, { status: 403 })
    }

    db.prepare('DELETE FROM report_templates WHERE id = ?').run(id)
    return NextResponse.json({ message: '删除成功' })
  } catch (error: unknown) {
    return apiError(error, '删除模板失败', '删除失败')
  }
}

// silence unused
void isOwnedBy
