import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

export async function GET() {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    // 非 admin 只导出自己的题目
    const ownerWhere = scope.isAdmin ? '' : 'WHERE q.owner_teacher_id = ?'
    const ownerParams = scope.isAdmin ? [] : [scope.teacherId]
    const questions = db.prepare(`
      SELECT q.*, c.name as class_name
      FROM questions q
      LEFT JOIN classes c ON q.class_id = c.id
      ${ownerWhere}
      ORDER BY q.created_at DESC
    `).all(...ownerParams) as Record<string, unknown>[]

    // CSV header
    const header = 'subject,grade,knowledge_point,question_text,standard_answer,grading_criteria,difficulty,common_errors,class_name'

    // CSV rows
    const rows = questions.map(q => {
      return [
        csvEscape(q.subject as string),
        csvEscape(q.grade as string),
        csvEscape(q.knowledge_point as string),
        csvEscape(q.question_text as string),
        csvEscape(q.standard_answer as string),
        csvEscape(q.grading_criteria as string),
        String(q.difficulty),
        csvEscape(q.common_errors as string),
        csvEscape((q.class_name as string) || ''),
      ].join(',')
    })

    const csv = [header, ...rows].join('\n')

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="questions_export.csv"',
      },
    })
  } catch (error: unknown) {
    return apiError(error, '导出题库错误', '导出失败')
  }
}

function csvEscape(value: string): string {
  if (!value) return '""'
  // If value contains comma, newline, or quote, wrap in quotes
  if (value.includes(',') || value.includes('\n') || value.includes('"')) {
    return '"' + value.replace(/"/g, '""') + '"'
  }
  return value
}
