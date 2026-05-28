import { NextResponse } from 'next/server'
import { spawn } from 'child_process'
import path from 'path'
import { isDemoMode } from '@/lib/demo-mode'

/**
 * POST /api/demo/reset
 * Header: Authorization: Bearer <DEMO_RESET_TOKEN>
 *
 * 把 demo 数据清零并重新塞种子。外部 cron（cron-job.org / GitHub Actions / Fly scheduled machine）
 * 每 N 小时调一次。
 *
 * 安全：仅 DEMO_MODE + token 匹配才执行；token 来自 DEMO_RESET_TOKEN 环境变量（必填）。
 */

export const dynamic = 'force-dynamic'
export const revalidate = 0

export async function POST(request: Request) {
  if (!isDemoMode()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }

  const expected = process.env.DEMO_RESET_TOKEN
  if (!expected) {
    return NextResponse.json({ error: 'DEMO_RESET_TOKEN not configured' }, { status: 500 })
  }

  const auth = request.headers.get('authorization') || ''
  const presented = auth.startsWith('Bearer ') ? auth.slice(7) : ''
  if (presented !== expected) {
    return NextResponse.json({ error: 'invalid token' }, { status: 401 })
  }

  // spawn 同步跑 seed-demo.ts —— 不阻塞 response stream
  const scriptPath = path.join(process.cwd(), 'scripts', 'seed-demo.ts')
  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(new TextEncoder().encode('---demo reset starting---\n'))
      const child = spawn('node', [scriptPath, '--reset'], {
        cwd: process.cwd(),
        env: process.env,
      })
      child.stdout.on('data', d => controller.enqueue(d))
      child.stderr.on('data', d => controller.enqueue(d))
      child.on('close', code => {
        controller.enqueue(new TextEncoder().encode(`---exit code ${code}---\n`))
        controller.close()
      })
    },
  })

  return new NextResponse(stream, {
    status: 200,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  })
}
