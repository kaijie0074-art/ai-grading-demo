import { NextResponse } from 'next/server'
import crypto from 'crypto'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// item 4: 学生批量导入
// POST { class_id?: number|null, students: [{ name, parent_email? }] }
// 同名学生（同班级 + 同 owner，未归档）自动跳过，避免重复导入。
export async function POST(request: Request) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = (await request.json().catch(() => ({}))) as {
      class_id?: number | string | null
      students?: { name?: unknown; parent_email?: unknown }[]
    }
    const classId: number | null = body.class_id ? Number(body.class_id) : null
    const rawList = body.students
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return NextResponse.json({ error: '请提供学生名单' }, { status: 400 })
    }

    // 归一化：去空名 + 单次提交内去重
    const seen = new Set<string>()
    const list: { name: string; parent_email: string | null }[] = []
    for (const item of rawList) {
      const name = typeof item?.name === 'string' ? item.name.trim() : ''
      if (!name || seen.has(name)) continue
      seen.add(name)
      const rawEmail = item?.parent_email
      const email = typeof rawEmail === 'string' && rawEmail.trim() ? rawEmail.trim() : null
      list.push({ name, parent_email: email })
    }
    if (list.length === 0) {
      return NextResponse.json({ error: '没有有效的学生姓名' }, { status: 400 })
    }
    if (list.length > 200) {
      return NextResponse.json({ error: '单次最多导入 200 名学生' }, { status: 400 })
    }

    // 已存在的同名学生（同班级 + 同 owner，未归档）→ 跳过
    const existRows = db
      .prepare(
        `SELECT name FROM students
         WHERE owner_teacher_id = ? AND archived = 0
           AND ${classId ? 'class_id = ?' : 'class_id IS NULL'}`,
      )
      .all(...(classId ? [scope.teacherId, classId] : [scope.teacherId])) as { name: string }[]
    const existing = new Set(existRows.map(r => r.name))

    const insert = db.prepare(`
      INSERT INTO students (name, class_id, parent_view_code, parent_email, login_pin, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    const created: string[] = []
    const skipped: string[] = []
    const tx = db.transaction(() => {
      for (const s of list) {
        if (existing.has(s.name)) {
          skipped.push(s.name)
          continue
        }
        const viewCode = String(crypto.randomInt(100000, 1000000))
        const loginPin = String(crypto.randomInt(1000, 10000))
        insert.run(s.name, classId, viewCode, s.parent_email, loginPin, scope.teacherId)
        created.push(s.name)
      }
    })
    tx()

    return NextResponse.json({
      created: created.length,
      skipped: skipped.length,
      skippedNames: skipped,
      message: `成功导入 ${created.length} 名学生${skipped.length ? `，跳过 ${skipped.length} 名同名已存在` : ''}`,
    })
  } catch (error) {
    return apiError(error, '批量导入学生错误', '导入失败')
  }
}
