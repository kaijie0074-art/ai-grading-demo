'use client'

/**
 * Phase: Grading —— 交卷后 AI 批改中的整屏过场。
 * 用分步推进的文案 + 动效，把 10~30s 的 AI 等待变得可感知、不焦虑。
 */
import { useEffect, useState } from 'react'
import { Loader2, CheckCircle2 } from 'lucide-react'

const STEPS = [
  '正在收卷，整理你的答案…',
  'AI 正在逐题批改…',
  '正在对照标准答案算分…',
  '正在为错题生成解析…',
  '马上就好，结果就来 🎉',
]

export function GradingPhase({ title }: { title: string }) {
  const [step, setStep] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setStep(s => Math.min(s + 1, STEPS.length - 1)), 3500)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="min-h-screen bg-gradient-to-br from-student to-student-fg text-white flex flex-col items-center justify-center px-8">
      <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center mb-6">
        <Loader2 size={32} className="animate-spin" />
      </div>
      <h1 className="text-[20px] font-semibold mb-1">AI 正在批改</h1>
      <p className="text-[13px] text-white/75 mb-8 text-center">{title}</p>

      <div className="w-full max-w-xs space-y-3">
        {STEPS.map((s, i) => (
          <div
            key={i}
            className={`flex items-center gap-2.5 text-[13px] transition-colors ${
              i < step ? 'text-white/55' : i === step ? 'text-white font-medium' : 'text-white/30'
            }`}
          >
            <span className="w-5 h-5 flex items-center justify-center shrink-0">
              {i < step ? (
                <CheckCircle2 size={16} />
              ) : i === step ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
              )}
            </span>
            {s}
          </div>
        ))}
      </div>

      <p className="text-[11.5px] text-white/55 mt-8 text-center">
        批改通常需要 10~30 秒，请不要关闭页面
      </p>
    </div>
  )
}
