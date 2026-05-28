import { NextResponse } from 'next/server'
import db from '@/lib/db'
import { requireOwnerScope } from '@/lib/owner'
import { apiError } from '@/lib/api-error'

interface ImportResult {
  success: number
  failed: number
  errors: string[]
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const scope = await requireOwnerScope()
    if (scope instanceof NextResponse) return scope

    const body = await request.json()
    const classId: number | null = body.class_id || null

    // 支持 JSON 数组格式（文档导入）
    if (body.questions && Array.isArray(body.questions)) {
      const result: ImportResult = { success: 0, failed: 0, errors: [] }

      const stmt = db.prepare(`
        INSERT INTO questions (subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors, class_id, owner_teacher_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)

      for (let i = 0; i < body.questions.length; i++) {
        try {
          const q = body.questions[i]
          if (!q.question_text || !q.standard_answer || !q.grading_criteria) {
            result.errors.push(`第 ${i + 1} 题: 题目、标准答案、评分标准不能为空`)
            result.failed++
            continue
          }
          const commonErrors = Array.isArray(q.common_errors) ? JSON.stringify(q.common_errors) : '[]'
          stmt.run(
            q.subject || '', q.grade || '', q.knowledge_point || '',
            q.question_text, q.standard_answer, q.grading_criteria,
            q.difficulty || 3, commonErrors, classId, scope.teacherId
          )
          result.success++
        } catch (err) {
          result.errors.push(`第 ${i + 1} 题: ${err instanceof Error ? err.message : '导入错误'}`)
          result.failed++
        }
      }

      return NextResponse.json(result)
    }

    // CSV 格式导入
    const csvContent: string = body.csv

    if (!csvContent) {
      return NextResponse.json({ error: '请提供 CSV 内容' }, { status: 400 })
    }

    const lines = csvContent.split('\n').filter(line => line.trim())
    if (lines.length < 2) {
      return NextResponse.json({ error: 'CSV 文件至少需要标题行和一行数据' }, { status: 400 })
    }

    // Expected CSV columns: subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors
    const header = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''))

    const result: ImportResult = { success: 0, failed: 0, errors: [] }

    const stmt = db.prepare(`
      INSERT INTO questions (subject, grade, knowledge_point, question_text, standard_answer, grading_criteria, difficulty, common_errors, class_id, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    for (let i = 1; i < lines.length; i++) {
      try {
        const values = parseCSVLine(lines[i])
        if (values.length < 6) {
          result.errors.push(`第 ${i + 1} 行: 列数不足，至少需要 6 列（科目, 年级, 知识点, 题目, 标准答案, 评分标准）`)
          result.failed++
          continue
        }

        const subject = values[0] || ''
        const grade = values[1] || ''
        const knowledgePoint = values[2] || ''
        const questionText = values[3]
        const standardAnswer = values[4]
        const gradingCriteria = values[5]
        const difficulty = values[6] ? parseInt(values[6]) : 3
        const commonErrors = values[7] ? values[7] : '[]'

        if (!questionText || !standardAnswer || !gradingCriteria) {
          result.errors.push(`第 ${i + 1} 行: 题目、标准答案、评分标准不能为空`)
          result.failed++
          continue
        }

        // Validate common_errors is valid JSON
        let parsedErrors = '[]'
        try {
          parsedErrors = JSON.stringify(JSON.parse(commonErrors))
        } catch {
          // If not valid JSON, treat as a single error string
          parsedErrors = JSON.stringify([commonErrors])
        }

        stmt.run(subject, grade, knowledgePoint, questionText, standardAnswer, gradingCriteria, difficulty, parsedErrors, classId, scope.teacherId)
        result.success++
      } catch (err) {
        result.errors.push(`第 ${i + 1} 行: ${err instanceof Error ? err.message : '解析错误'}`)
        result.failed++
      }
    }

    return NextResponse.json(result)
  } catch (error: unknown) {
    return apiError(error, '导入题库错误', '导入失败')
  }
}

function parseCSVLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]

    if (inQuotes) {
      if (char === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        current += char
      }
    } else {
      if (char === '"') {
        inQuotes = true
      } else if (char === ',') {
        result.push(current.trim())
        current = ''
      } else {
        current += char
      }
    }
  }

  result.push(current.trim())
  return result
}
