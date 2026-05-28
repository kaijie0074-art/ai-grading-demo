import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope, ownerFilterClause } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

// GET: 新教师上手进度——各核心实体是否已有数据，供工作台引导清单判断步骤完成情况。
export async function GET() {
  const scope = await requireOwnerScope()
  if (scope instanceof NextResponse) return scope
  try {
    const count = (table: string): number => {
      const f = ownerFilterClause('WHERE', '', scope)
      return (db.prepare(`SELECT COUNT(*) AS c FROM ${table}${f.sql}`).get(...f.params) as { c: number }).c
    }
    return NextResponse.json({
      classes: count('classes'),
      students: count('students'),
      questions: count('questions'),
      homeworks: count('objective_homeworks'),
      reports: count('parent_reports'),
    })
  } catch (error) {
    return apiError(error, '上手进度获取失败', '获取失败')
  }
}
