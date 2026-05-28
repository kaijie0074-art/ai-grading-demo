import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

function escapeCsv(value: unknown): string {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

function buildCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const lines = [headers.join(',')]
  for (const row of rows) {
    lines.push(headers.map(h => escapeCsv(row[h])).join(','))
  }
  return '﻿' + lines.join('\n') // BOM for Excel Chinese support
}

// POST: 导出 CSV
export async function POST(req: NextRequest) {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await req.json()
    const { type, class_id, homework_id, start_date, end_date } = body as {
      type: string
      class_id?: number
      homework_id?: number
      start_date?: string
      end_date?: string
    }

    let csv = ''
    let filename = ''

    switch (type) {
      case 'students': {
        let sql = `SELECT s.id, s.name, c.name AS class_name, s.created_at
          FROM students s LEFT JOIN classes c ON c.id = s.class_id WHERE 1=1`
        const params: (string | number)[] = []
        if (!scope.isAdmin) { sql += ' AND s.owner_teacher_id = ?'; params.push(scope.teacherId) }
        if (class_id) { sql += ' AND s.class_id = ?'; params.push(class_id) }
        sql += ' ORDER BY s.id'
        const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
        csv = buildCsv(['id', '姓名', '班级', '创建时间'], rows)
        filename = 'students'
        break
      }
      case 'homeworks': {
        let sql = `SELECT h.id, h.title, c.name AS class_name, h.subject, h.status,
          h.deadline, h.published_at, h.created_at
          FROM objective_homeworks h LEFT JOIN classes c ON c.id = h.class_id WHERE 1=1`
        const params: (string | number)[] = []
        if (!scope.isAdmin) { sql += ' AND h.owner_teacher_id = ?'; params.push(scope.teacherId) }
        if (class_id) { sql += ' AND h.class_id = ?'; params.push(class_id) }
        if (start_date) { sql += ' AND h.created_at >= ?'; params.push(start_date) }
        if (end_date) { sql += ' AND h.created_at <= ?'; params.push(end_date + ' 23:59:59') }
        sql += ' ORDER BY h.id'
        const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
        csv = buildCsv(['id', '标题', '班级', '学科', '状态', '截止时间', '发布时间', '创建时间'], rows)
        filename = 'homeworks'
        break
      }
      case 'submissions': {
        let sql = `SELECT s.id, s.student_name, h.title AS homework_title,
          c.name AS class_name, s.total_score, s.max_score, s.submitted_at
          FROM objective_submissions s
          LEFT JOIN objective_homeworks h ON h.id = s.homework_id
          LEFT JOIN classes c ON c.id = h.class_id
          WHERE 1=1`
        const params: (string | number)[] = []
        if (!scope.isAdmin) { sql += ' AND h.owner_teacher_id = ?'; params.push(scope.teacherId) }
        if (class_id) { sql += ' AND h.class_id = ?'; params.push(class_id) }
        if (homework_id) { sql += ' AND s.homework_id = ?'; params.push(homework_id) }
        if (start_date) { sql += ' AND s.submitted_at >= ?'; params.push(start_date) }
        if (end_date) { sql += ' AND s.submitted_at <= ?'; params.push(end_date + ' 23:59:59') }
        sql += ' ORDER BY s.id'
        const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
        csv = buildCsv(['id', '学生姓名', '作业标题', '班级', '得分', '满分', '提交时间'], rows)
        filename = 'submissions'
        break
      }
      case 'reports': {
        let sql = `SELECT pr.id, pr.student_name, pr.period, pr.report_type,
          pr.status, pr.final_content, pr.created_at
          FROM parent_reports pr
          LEFT JOIN objective_homeworks h ON h.id = pr.homework_id
          WHERE 1=1`
        const params: (string | number)[] = []
        if (!scope.isAdmin) { sql += ' AND pr.owner_teacher_id = ?'; params.push(scope.teacherId) }
        if (class_id) { sql += ' AND h.class_id = ?'; params.push(class_id) }
        if (start_date) { sql += ' AND pr.created_at >= ?'; params.push(start_date) }
        if (end_date) { sql += ' AND pr.created_at <= ?'; params.push(end_date + ' 23:59:59') }
        sql += ' ORDER BY pr.id'
        const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
        csv = buildCsv(['id', '学生姓名', '周期', '类型', '状态', '内容', '创建时间'], rows)
        filename = 'parent_reports'
        break
      }
      case 'wrong_answers': {
        let sql = `SELECT a.id, a.submission_id, s.student_name, h.title AS homework_title,
          q.question_text, q.question_type, a.student_answer, a.standard_answer,
          a.is_correct, a.score, a.knowledge_point
          FROM objective_answers a
          LEFT JOIN objective_submissions s ON s.id = a.submission_id
          LEFT JOIN objective_homeworks h ON h.id = s.homework_id
          LEFT JOIN objective_questions q ON q.id = a.question_id
          WHERE a.is_correct = 0`
        const params: (string | number)[] = []
        if (!scope.isAdmin) { sql += ' AND h.owner_teacher_id = ?'; params.push(scope.teacherId) }
        if (class_id) { sql += ' AND h.class_id = ?'; params.push(class_id) }
        if (homework_id) { sql += ' AND s.homework_id = ?'; params.push(homework_id) }
        sql += ' ORDER BY a.id'
        const rows = db.prepare(sql).all(...params) as Record<string, unknown>[]
        csv = buildCsv(['id', '提交ID', '学生姓名', '作业标题', '题目', '题型', '学生答案', '标准答案', '是否正确', '得分', '知识点'], rows)
        filename = 'wrong_answers'
        break
      }
      default:
        return NextResponse.json({ error: '未知的导出类型' }, { status: 400 })
    }

    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    })
  } catch (error: unknown) {
    return apiError(error, 'CSV 导出错误', '导出失败')
  }
}
