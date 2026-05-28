'use client'

/**
 * AI 跟进建议区块：纯展示组件。生成逻辑（依赖 data/range）保留在 page.tsx，
 * 通过 props 注入回调与状态。
 */

import { Sparkles, Loader2 } from 'lucide-react'
import { AIBlock } from '@/components/ui'
import type { AiProfile } from './shared'

interface AiSuggestionBlockProps {
  savedAiProfile: AiProfile | null
  suggestion: string
  suggestionError: string
  generatingSuggestion: boolean
  onGenerate: () => void
}

export function AiSuggestionBlock({
  savedAiProfile, suggestion, suggestionError, generatingSuggestion, onGenerate,
}: AiSuggestionBlockProps) {
  return (
    <AIBlock
      title="AI 跟进建议"
      subtitle={savedAiProfile ? `更新于 ${savedAiProfile.generated_at?.slice(0, 16)}` : '基于本学生数据生成'}
      action={
        <button
          onClick={onGenerate}
          disabled={generatingSuggestion}
          className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-ai text-white text-[11.5px] hover:opacity-90 disabled:opacity-50"
        >
          {generatingSuggestion ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
          {generatingSuggestion ? '生成中' : savedAiProfile ? '重新生成' : '生成建议'}
        </button>
      }
    >
      {suggestionError ? (
        <div className="rounded bg-danger-soft border border-danger/20 px-3 py-2 mb-3 text-[12.5px] text-danger">{suggestionError}</div>
      ) : null}
      {suggestion ? (
        <div className="whitespace-pre-wrap leading-relaxed">{suggestion}</div>
      ) : (
        <p className="text-n-500">点击右上角生成，AI 会基于薄弱知识点、错因分布、练习完成度给出针对性教学建议。</p>
      )}
    </AIBlock>
  )
}
