import { NextRequest, NextResponse } from 'next/server'
import db from '@/lib/db'
import { apiError } from '@/lib/api-error'

// item 9: 学生端登录用的班级名单
// GET ?classId=X —— 返回某班级未归档学生的 id + name，供登录页「选名字」用（公开访问）。
export async function GET(req: NextRequest) {
  try {
    const classId = Number(req.nextUrl.searchParams.get('classId') || '')
    if (!classId) {
      return NextResponse.json({ error: '缺少班级' }, { status: 400 })
    }
    const students = db
      .prepare(`SELECT id, name FROM students WHERE class_id = ? AND archived = 0 ORDER BY name`)
      .all(classId)
    return NextResponse.json({ students })
  } catch (error) {
    return apiError(error, '获取班级名单错误', '获取失败')
  }
}
