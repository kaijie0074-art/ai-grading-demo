'use client'

/**
 * 学生学习画像页：入口容器。负责画像主数据 / AI 建议的 state 与 fetch，
 * 各 UI 区块拆分在 _components/ 下（原单文件 710 行）。
 */

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { ChevronLeft, AlertCircle } from 'lucide-react'
import { apiGet, apiSend, errorMessage } from '@/lib/api-client'
import type { ProfileData, AiProfile } from './_components/shared'
import { Loading } from './_components/shared'
import { ProfileHeader } from './_components/ProfileHeader'
import { WeakPointsSection } from './_components/WeakPointsSection'
import { AiSuggestionBlock } from './_components/AiSuggestionBlock'
import { WrongQuestionList } from './_components/WrongQuestionList'
import { TeacherNotesSection } from './_components/TeacherNotesSection'

export default function TeacherStudentProfilePage({ params }: { params: { id: string } }) {
  const [data, setData] = useState<ProfileData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [range, setRange] = useState<'7d' | '30d' | 'all'>('all')
  const [suggestion, setSuggestion] = useState('')
  const [generatingSuggestion, setGeneratingSuggestion] = useState(false)
  const [suggestionError, setSuggestionError] = useState('')
  const [savedAiProfile, setSavedAiProfile] = useState<AiProfile | null>(null)

  const fetchProfile = useCallback(async () => {
    setLoading(true); setError('')
    try {
      setData(await apiGet<ProfileData>(`/api/student-profile?studentId=${params.id}&range=${range}`))
    } catch (err: unknown) {
      setError(errorMessage(err, '获取学习画像失败'))
    } finally { setLoading(false) }
  }, [params.id, range])

  const fetchSavedAiProfile = useCallback(async () => {
    try {
      const profile = await apiGet<AiProfile | null>(`/api/student-profile/ai-summary?studentId=${params.id}`)
      if (profile) { setSavedAiProfile(profile); if (profile.teacher_suggestion) setSuggestion(profile.teacher_suggestion) }
    } catch { /* ignore */ }
  }, [params.id])

  useEffect(() => {
    fetchProfile(); fetchSavedAiProfile()
  }, [fetchProfile, fetchSavedAiProfile])

  const handleGenerateSuggestion = async () => {
    setGeneratingSuggestion(true); setSuggestionError(''); setSuggestion('')
    try {
      const result = await apiSend<{ suggestion: string }>(
        '/api/teacher/student-profile/generate-suggestion',
        'POST',
        { studentId: Number(params.id), range },
      )
      setSuggestion(result.suggestion)
      await apiSend('/api/student-profile/save-ai-summary', 'POST', {
        studentId: Number(params.id),
        teacherSuggestion: result.suggestion,
        priorityKnowledgePoints: data?.enhancedWeakPoints?.map(wp => wp.knowledge_point) || [],
        nextActions: data?.nextStagePath || [],
      })
      fetchSavedAiProfile()
    } catch (err: unknown) {
      setSuggestionError(errorMessage(err, '生成失败，请稍后重试'))
    } finally { setGeneratingSuggestion(false) }
  }

  if (loading) return <Loading />
  if (error) {
    return (
      <div className="space-y-4">
        <Link href="/students" className="inline-flex items-center gap-1 text-[12.5px] text-n-500 hover:text-n-700">
          <ChevronLeft size={14} /> 返回学生列表
        </Link>
        <div className="card p-4 bg-danger-soft border-danger/30 text-danger inline-flex items-center gap-2 text-[13px]">
          <AlertCircle size={14} /> {error}
        </div>
      </div>
    )
  }
  if (!data) return null

  return (
    <div className="space-y-5">
      <ProfileHeader data={data} range={range} setRange={setRange} />

      <WeakPointsSection data={data} />

      <AiSuggestionBlock
        savedAiProfile={savedAiProfile}
        suggestion={suggestion}
        suggestionError={suggestionError}
        generatingSuggestion={generatingSuggestion}
        onGenerate={handleGenerateSuggestion}
      />

      <WrongQuestionList wrongQuestions={data.wrongQuestions} onSaved={fetchProfile} />

      <TeacherNotesSection studentId={params.id} data={data} />
    </div>
  )
}
