'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft, BookOpen, ChevronDown, ChevronUp, Loader2, AlertCircle, Save,
  Star, FileText, Users, Sparkles, Trash2, Download,
} from 'lucide-react'
import QuestionText from '@/components/ui/QuestionText'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast, useConfirm } from '@/components/ui'
import { analyzeQuestionFragmentation } from '@/lib/question-quality'

interface SimilarQuestion {
  question_text: string
  question_type: 'choice' | 'blank' | 'judge'
  options: string[]
  standard_answer: string
  explanation?: string
  difficulty: number
}

interface LessonItem {
  question_text: string
  knowledge_point: string
  standard_answer: string
  difficulty: number
  teaching_focus: string
  common_mistakes: string[]
  suggested_approach: string
  is_key?: boolean
  deep_analysis?: string
  similar_questions?: SimilarQuestion[]
}

interface Detail {
  id: number
  paper_name: string
  subject: string
  grade: string
  material_type: string
  lesson_summary: string
  items: LessonItem[]
  answer_key: Record<string, string> | null
  teacher_notes: string
  class_id: number | null
  class_name: string
  created_at: string
  updated_at: string
}

interface ClassListItem { id: number; name: string }

const MATERIAL_TYPE_LABEL: Record<string, string> = {
  exam: '试卷 / 习题',
  textbook: '教材 / 知识资料',
  notes: '笔记 / 讲义',
}

type Tab = 'all' | 'key' | 'notes'

export default function LessonPrepDetailPage() {
  const params = useParams<{ id: string }>()
  const router = useRouter()
  const toast = useToast()
  const confirm = useConfirm()
  const { data, loading, error, setData } = useApi<Detail>(`/api/lesson-preps/${params.id}`)
  const { data: classes = [] } = useApi<ClassListItem[]>('/api/classes')
  const [tab, setTab] = useState<Tab>('all')
  const [notesDraft, setNotesDraft] = useState('')
  const [savingNotes, setSavingNotes] = useState(false)
  const [savingClass, setSavingClass] = useState(false)
  const [deepAnalysisLoading, setDeepAnalysisLoading] = useState<Record<number, boolean>>({})
  const [similarLoading, setSimilarLoading] = useState<Record<number, boolean>>({})
  const [batchSimilarLoading, setBatchSimilarLoading] = useState(false)

  // 首次加载完成后用服务端数据初始化笔记草稿（仅一次，避免后续 setData 覆盖未保存的输入）
  const notesSeeded = useRef(false)
  useEffect(() => {
    if (data && !notesSeeded.current) {
      notesSeeded.current = true
      setNotesDraft(data.teacher_notes || '')
    }
  }, [data])

  // 从「新建备课」自动保存跳转过来（?created=1）：提示一次并清掉 query
  const createdNotified = useRef(false)
  useEffect(() => {
    if (createdNotified.current) return
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('created') === '1') {
      createdNotified.current = true
      toast('备课已自动保存到记录，刷新也不会丢', 'success')
      router.replace(`/lesson-prep/${params.id}`)
    }
  }, [toast, router, params.id])

  const toggleKey = async (idx: number) => {
    if (!data) return
    const items = data.items.map((it, i) => i === idx ? { ...it, is_key: !it.is_key } : it)
    setData({ ...data, items })
    try {
      await apiSend(`/api/lesson-preps/${params.id}`, 'PATCH', { items })
    } catch { /* 静默失败 */ }
  }

  const saveNotes = async () => {
    setSavingNotes(true)
    try {
      const d = await apiSend<Detail>(`/api/lesson-preps/${params.id}`, 'PATCH', { teacher_notes: notesDraft })
      setData(d)
    } catch { /* 静默失败 */ } finally { setSavingNotes(false) }
  }

  const setClassBinding = async (cid: number | null) => {
    if (!data) return
    setSavingClass(true)
    try {
      const cname = cid ? classes.find(c => c.id === cid)?.name || '' : ''
      const d = await apiSend<Detail>(`/api/lesson-preps/${params.id}`, 'PATCH', { class_id: cid, class_name: cname })
      setData(d)
    } catch { /* 静默失败 */ } finally { setSavingClass(false) }
  }

  const requestDeepAnalysis = async (idx: number) => {
    if (!data) return
    const item = data.items[idx]
    if (!item) return
    setDeepAnalysisLoading(prev => ({ ...prev, [idx]: true }))
    try {
      const out = await apiSend<{ item?: LessonItem }>(
        `/api/lesson-preps/${params.id}/deep-analysis`,
        'POST',
        { item_index: idx },
      )
      if (out.item) {
        const items = [...data.items]
        items[idx] = out.item
        setData({ ...data, items })
      }
    } catch (err) {
      toast(errorMessage(err, '生成失败'), 'error')
    } finally {
      setDeepAnalysisLoading(prev => ({ ...prev, [idx]: false }))
    }
  }

  const requestSimilar = async (idx: number) => {
    if (!data) return
    const item = data.items[idx]
    if (!item) return
    setSimilarLoading(prev => ({ ...prev, [idx]: true }))
    try {
      const out = await apiSend<{ item?: LessonItem }>(
        `/api/lesson-preps/${params.id}/generate-similar`,
        'POST',
        { item_index: idx, count: 3 },
      )
      if (out.item) {
        const items = [...data.items]
        items[idx] = out.item
        setData({ ...data, items })
      }
    } catch (err) {
      toast(errorMessage(err, '生成失败'), 'error')
    } finally {
      setSimilarLoading(prev => ({ ...prev, [idx]: false }))
    }
  }

  /** 对所有重点题"一键批量生成同类题"——后端 mapLimit 并发 3 跑 */
  const batchGenerateSimilar = async () => {
    if (!data || batchSimilarLoading) return
    setBatchSimilarLoading(true)
    try {
      const out = await apiSend<{ total: number; success: number; failed: number; items?: LessonItem[]; message?: string }>(
        `/api/lesson-preps/${params.id}/generate-similar-batch`,
        'POST',
        { count: 3, only_missing: true },
      )
      if (out.items) setData({ ...data, items: out.items })
      if (out.total === 0) {
        toast(out.message || '所有重点题都已生成同类题', 'info')
      } else if (out.failed === 0) {
        toast(`✅ 已为 ${out.success} 道重点题生成同类题`, 'success')
      } else {
        toast(`完成 ${out.success}/${out.total}，${out.failed} 道失败（可单题"重新生成"重试）`, 'info')
      }
    } catch (err) {
      toast(errorMessage(err, '批量生成失败'), 'error')
    } finally {
      setBatchSimilarLoading(false)
    }
  }

  /** 教师手动修正某题的 standard_answer —— AI 可能猜错（如 4/5 被简化为 5）或没识别出答案 */
  const saveAnswer = async (idx: number, newAnswer: string) => {
    if (!data) return
    const newItems = [...data.items]
    newItems[idx] = { ...newItems[idx], standard_answer: newAnswer }
    setData({ ...data, items: newItems })
    try {
      await apiSend(`/api/lesson-preps/${params.id}`, 'PATCH', { items: newItems })
      toast('答案已保存', 'success')
    } catch (err) {
      toast(errorMessage(err, '保存失败'), 'error')
      setData({ ...data })
    }
  }

  /** 单题 vision OCR：把题面所有 `![公式](.../eq_N.png)` 调 vision AI 识别成纯文字回填 */
  const [ocrLoading, setOcrLoading] = useState<Record<number, boolean>>({})
  const ocrSingle = async (idx: number) => {
    if (!data) return
    setOcrLoading(prev => ({ ...prev, [idx]: true }))
    toast('正在用 vision AI 识别公式图（每张约 3-5 秒）…', 'info')
    try {
      const out = await apiSend<{ items?: LessonItem[]; ocrCount: number; replacedCount: number; message?: string }>(
        `/api/lesson-preps/${params.id}/ocr-formulas`,
        'POST',
        { item_index: idx },
      )
      if (out.items) setData({ ...data, items: out.items })
      toast(out.message || `OCR 完成（${out.ocrCount} 张图，${out.replacedCount} 处回填）`, 'success')
    } catch (err) {
      toast(errorMessage(err, 'OCR 失败'), 'error')
    } finally {
      setOcrLoading(prev => ({ ...prev, [idx]: false }))
    }
  }

  /** 批量 vision OCR：扫所有"占位符 ≥ 3"的题，一键识别 + 回填 */
  const [batchOcrLoading, setBatchOcrLoading] = useState(false)
  const ocrAllFragmented = async () => {
    if (!data || batchOcrLoading) return
    setBatchOcrLoading(true)
    toast('正在批量识别所有公式题的图片，可能需要 1-3 分钟…', 'info')
    try {
      const out = await apiSend<{ items?: LessonItem[]; ocrCount: number; replacedCount: number; itemCount: number; message?: string }>(
        `/api/lesson-preps/${params.id}/ocr-formulas`,
        'POST',
        { only_fragmented: true },
      )
      if (out.items) setData({ ...data, items: out.items })
      toast(`✅ ${out.message || `OCR ${out.ocrCount} 张图`}`, 'success')
    } catch (err) {
      toast(errorMessage(err, '批量 OCR 失败'), 'error')
    } finally {
      setBatchOcrLoading(false)
    }
  }

  /** 单题"AI 补答案"——用 gpt-5.5（fallback Mimo）单独问这道题的答案，回填到 standard_answer */
  const [fillAnsLoading, setFillAnsLoading] = useState<Record<number, boolean>>({})
  const fillAnswer = async (idx: number) => {
    if (!data) return
    setFillAnsLoading(prev => ({ ...prev, [idx]: true }))
    try {
      const out = await apiSend<{ items?: LessonItem[]; filled: number; message?: string }>(
        `/api/lesson-preps/${params.id}/fill-answers`,
        'POST',
        { item_index: idx },
      )
      if (out.items) setData({ ...data, items: out.items })
      toast(out.filled > 0 ? `✅ ${out.message || '答案已补充'}` : 'AI 也没识别出来，请手动填写', out.filled > 0 ? 'success' : 'info')
    } catch (err) {
      toast(errorMessage(err, 'AI 补答案失败'), 'error')
    } finally {
      setFillAnsLoading(prev => ({ ...prev, [idx]: false }))
    }
  }

  /** 教师手动修正某题的 question_text —— docx 转录可能含乱字符（如把 P 误转录成 M、出现题面没有的 B'）;
   *  补全题面让 AI 重新生成解析时不再瞎写 */
  const saveQuestionText = async (idx: number, newText: string) => {
    if (!data) return
    const trimmed = newText.trim()
    if (!trimmed) {
      toast('题面不能为空', 'error')
      return
    }
    const newItems = [...data.items]
    newItems[idx] = { ...newItems[idx], question_text: trimmed }
    setData({ ...data, items: newItems })
    try {
      await apiSend(`/api/lesson-preps/${params.id}`, 'PATCH', { items: newItems })
      toast('题面已保存', 'success')
    } catch (err) {
      toast(errorMessage(err, '保存失败'), 'error')
      setData({ ...data })
    }
  }

  /** 导出所有重点题的同类题
   *  - mode=student（默认）：只含题面 + 选项，给学生打印
   *  - mode=teacher：附原题备课信息 + 每道题的答案 + 详细分步解析（旧简短解析会实时 AI 升级）
   */
  const exportSimilar = (format: 'docx' | 'pdf', mode: 'student' | 'teacher' = 'student') => {
    if (!data) return
    if (mode === 'teacher') {
      // 教师版第一次导出可能要补丁 AI（最多 ~30s），提示用户耐心等
      toast('正在生成教师版（含详细解析），首次可能需要 10-30 秒…', 'info')
    }
    window.location.href = `/api/lesson-preps/${params.id}/export-similar?format=${format}&mode=${mode}`
  }

  const handleDelete = async () => {
    if (!data) return
    if (!(await confirm({ message: `确定删除备课 "${data.paper_name}"？`, danger: true }))) return
    try {
      await apiSend(`/api/lesson-preps/${params.id}`, 'DELETE')
      router.push('/lesson-prep')
    } catch (err) { toast(errorMessage(err, '删除失败'), 'error') }
  }

  const keyItems = useMemo(() => {
    if (!data) return [] as Array<{ idx: number; item: LessonItem }>
    return data.items.map((item, idx) => ({ idx, item })).filter(x => x.item.is_key)
  }, [data])

  if (loading) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-5xl mx-auto px-4 text-center text-n-400 inline-flex items-center justify-center gap-2 w-full">
          <Loader2 size={16} className="animate-spin" /> 加载中...
        </div>
      </main>
    )
  }

  if (error || !data) {
    return (
      <main className="min-h-screen bg-n-50 py-8">
        <div className="max-w-5xl mx-auto px-4">
          <div className="bg-danger-soft border border-danger/30 rounded p-3 inline-flex items-start gap-2">
            <AlertCircle size={14} className="text-danger shrink-0 mt-0.5" />
            <p className="text-[13px] text-danger">{error || '备课不存在'}</p>
          </div>
          <Link href="/lesson-prep" className="inline-flex items-center gap-1 mt-4 text-[13px] text-n-500 hover:text-n-700">
            <ArrowLeft size={14} /> 返回列表
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-n-50 py-6">
      <div className="max-w-5xl mx-auto px-4">
        {/* 顶部 */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="min-w-0 flex-1">
            <Link href="/lesson-prep" className="inline-flex items-center gap-1 text-[13px] text-n-500 hover:text-n-700 mb-1">
              <ArrowLeft size={14} /> 返回列表
            </Link>
            <h1 className="text-xl font-bold text-n-900 inline-flex items-center gap-2">
              <BookOpen size={20} className="text-teacher" /> {data.paper_name}
            </h1>
            <p className="text-[12px] text-n-500 mt-0.5">
              {[data.subject, data.grade, MATERIAL_TYPE_LABEL[data.material_type] || data.material_type]
                .filter(Boolean).join(' · ')}
              <span className="mx-1">·</span>{data.items.length} 条批注
              {keyItems.length > 0 ? <span className="ml-1 text-warning">· {keyItems.length} 道重点</span> : null}
            </p>
          </div>
          <button
            onClick={handleDelete}
            className="inline-flex items-center gap-1 h-9 px-3 rounded border border-n-200 text-[13px] text-n-500 hover:bg-danger-soft hover:text-danger hover:border-danger/40"
          >
            <Trash2 size={13} /> 删除
          </button>
        </div>

        {/* 班级绑定 + 概要 */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
          <div className="bg-white border border-n-200 rounded-lg p-3">
            <label className="block text-[11.5px] font-medium text-n-500 mb-1.5 inline-flex items-center gap-1">
              <Users size={11} /> 关联班级
            </label>
            <select
              value={data.class_id ?? ''}
              onChange={e => setClassBinding(e.target.value ? parseInt(e.target.value) : null)}
              disabled={savingClass}
              className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
            >
              <option value="">不关联班级</option>
              {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {data.lesson_summary && (
            <div className="bg-white border border-n-200 rounded-lg p-3">
              <div className="text-[11.5px] font-medium text-teacher mb-1">整体备课思路</div>
              <p className="text-[12.5px] text-n-700 leading-relaxed whitespace-pre-wrap line-clamp-4">{data.lesson_summary}</p>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-n-200 mb-3">
          <TabBtn active={tab === 'all'} onClick={() => setTab('all')}>
            全部题目 <span className="ml-1 text-n-400">{data.items.length}</span>
          </TabBtn>
          <TabBtn active={tab === 'key'} onClick={() => setTab('key')}>
            <Star size={12} className="inline mr-1 -mt-0.5" />代讲题目 <span className="ml-1 text-n-400">{keyItems.length}</span>
          </TabBtn>
          <TabBtn active={tab === 'notes'} onClick={() => setTab('notes')}>
            <FileText size={12} className="inline mr-1 -mt-0.5" />备课笔记
          </TabBtn>
        </div>

        {tab === 'all' && (
          <div className="space-y-3">
            {data.items.length === 0 ? (
              <div className="bg-white border border-n-200 rounded-lg p-8 text-center text-n-400 text-sm">没有解析出题目</div>
            ) : data.items.map((item, i) => (
              <ItemCard
                key={i} index={i} item={item}
                showStar
                onToggleKey={() => toggleKey(i)}
                onSaveAnswer={(ans) => saveAnswer(i, ans)}
                onSaveQuestionText={(t) => saveQuestionText(i, t)}
                onOcr={() => ocrSingle(i)}
                ocrLoading={!!ocrLoading[i]}
                onFillAnswer={() => fillAnswer(i)}
                fillAnsLoading={!!fillAnsLoading[i]}
                showDeepAnalysis
                deepAnalysisLoading={!!deepAnalysisLoading[i]}
                onRequestDeepAnalysis={() => requestDeepAnalysis(i)}
                showSimilar
                similarLoading={!!similarLoading[i]}
                onRequestSimilar={() => requestSimilar(i)}
              />
            ))}
          </div>
        )}

        {tab === 'key' && (
          <div className="space-y-3">
            {keyItems.length === 0 ? (
              <div className="bg-white border border-n-200 rounded-lg p-8 text-center text-n-400 text-sm">
                还没标记重点题目。在"全部题目"里点 <Star size={12} className="inline -mt-0.5 text-warning" /> 标记重点题。
              </div>
            ) : (
            <>
              {(() => {
                const hasAnySimilar = keyItems.some(({ item }) => Array.isArray(item.similar_questions) && item.similar_questions.length > 0)
                const missingCount = keyItems.filter(({ item }) => !item.similar_questions || item.similar_questions.length === 0).length
                return (
                  <div className="bg-white border border-n-200 rounded-lg p-3 flex flex-wrap items-center gap-2">
                    <button
                      onClick={batchGenerateSimilar}
                      disabled={batchSimilarLoading || missingCount === 0}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded bg-ai text-white text-[13px] hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                      title={missingCount === 0 ? '所有重点题都已生成同类题' : `为 ${missingCount} 道未生成的重点题批量出题`}
                    >
                      {batchSimilarLoading ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                      {batchSimilarLoading
                        ? `批量生成中…（${keyItems.length} 道并发跑 AI）`
                        : missingCount === 0
                          ? '全部已生成'
                          : `一键生成同类题（${missingCount} 道）`}
                    </button>
                    <button
                      onClick={ocrAllFragmented}
                      disabled={batchOcrLoading}
                      className="inline-flex items-center gap-1.5 h-9 px-3 rounded border border-warning/40 text-[12.5px] text-warning hover:bg-warning-soft disabled:opacity-50"
                      title="用 vision AI 把所有题面公式 PNG 识别成纯文字回填——解锁碎题 AI 解析能力"
                    >
                      {batchOcrLoading ? <Loader2 size={12} className="animate-spin" /> : '🤖'}
                      {batchOcrLoading ? '批量识别中…' : 'AI 识别公式图'}
                    </button>
                    <div className="w-px h-5 bg-n-200 mx-0.5" />
                    <div className="inline-flex items-center gap-1">
                      <span className="text-[11.5px] text-n-500 mr-1">学生版：</span>
                      <button
                        onClick={() => exportSimilar('docx', 'student')}
                        disabled={!hasAnySimilar}
                        className="inline-flex items-center gap-1 h-9 px-2.5 rounded border border-n-200 text-[12.5px] text-n-700 hover:bg-n-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={hasAnySimilar ? '只含题面+选项，可直接打印发学生' : '请先生成同类题'}
                      >
                        <Download size={12} /> Word
                      </button>
                      <button
                        onClick={() => exportSimilar('pdf', 'student')}
                        disabled={!hasAnySimilar}
                        className="inline-flex items-center gap-1 h-9 px-2.5 rounded border border-n-200 text-[12.5px] text-n-700 hover:bg-n-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={hasAnySimilar ? '只含题面+选项 PDF' : '请先生成同类题'}
                      >
                        <Download size={12} /> PDF
                      </button>
                    </div>
                    <div className="inline-flex items-center gap-1">
                      <span className="text-[11.5px] text-ai mr-1 font-medium">教师版：</span>
                      <button
                        onClick={() => exportSimilar('docx', 'teacher')}
                        disabled={!hasAnySimilar}
                        className="inline-flex items-center gap-1 h-9 px-2.5 rounded border border-ai/40 text-[12.5px] text-ai hover:bg-ai-soft disabled:opacity-40 disabled:cursor-not-allowed"
                        title={hasAnySimilar ? '含备课信息 + 答案 + 详细分步解析（首次 10-30s 升级解析）' : '请先生成同类题'}
                      >
                        <Download size={12} /> Word
                      </button>
                      <button
                        onClick={() => exportSimilar('pdf', 'teacher')}
                        disabled={!hasAnySimilar}
                        className="inline-flex items-center gap-1 h-9 px-2.5 rounded border border-ai/40 text-[12.5px] text-ai hover:bg-ai-soft disabled:opacity-40 disabled:cursor-not-allowed"
                        title={hasAnySimilar ? '教师版 PDF（含详细解析）' : '请先生成同类题'}
                      >
                        <Download size={12} /> PDF
                      </button>
                    </div>
                    <span className="ml-auto text-[11.5px] text-n-400">
                      重点题 {keyItems.length} 道 · 已生成 {keyItems.length - missingCount}/{keyItems.length}
                    </span>
                  </div>
                )
              })()}
              {keyItems.map(({ idx, item }, displayIdx) => (
              <ItemCard
                key={idx} index={displayIdx} item={item}
                showStar
                onToggleKey={() => toggleKey(idx)}
                onSaveAnswer={(ans) => saveAnswer(idx, ans)}
                onSaveQuestionText={(t) => saveQuestionText(idx, t)}
                onOcr={() => ocrSingle(idx)}
                ocrLoading={!!ocrLoading[idx]}
                onFillAnswer={() => fillAnswer(idx)}
                fillAnsLoading={!!fillAnsLoading[idx]}
                showDeepAnalysis
                deepAnalysisLoading={!!deepAnalysisLoading[idx]}
                onRequestDeepAnalysis={() => requestDeepAnalysis(idx)}
                showSimilar
                similarLoading={!!similarLoading[idx]}
                onRequestSimilar={() => requestSimilar(idx)}
              />
            ))}
            </>
            )}
          </div>
        )}

        {tab === 'notes' && (
          <div className="bg-white border border-n-200 rounded-lg p-5">
            <label className="block text-[13px] font-medium text-n-800 mb-2">备课笔记</label>
            <textarea
              value={notesDraft}
              onChange={e => setNotesDraft(e.target.value)}
              placeholder="记录课堂安排、讲解顺序、要补充的例题、本班特殊情况……"
              rows={12}
              className="w-full px-3 py-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none resize-y"
            />
            <div className="mt-3 flex items-center justify-between">
              <p className="text-[11.5px] text-n-400">最后更新 {data.updated_at}</p>
              <button
                onClick={saveNotes}
                disabled={savingNotes || notesDraft === data.teacher_notes}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded bg-teacher text-white text-[13px] hover:opacity-90 disabled:bg-n-300"
              >
                {savingNotes ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
                {savingNotes ? '保存中…' : (notesDraft === data.teacher_notes ? '已保存' : '保存笔记')}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

function TabBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`px-3.5 h-9 text-[13px] transition border-b-2 -mb-px ${
        active ? 'text-teacher border-teacher font-medium' : 'text-n-600 border-transparent hover:text-n-900'
      }`}
    >
      {children}
    </button>
  )
}

function DifficultyStars({ d }: { d: number }) {
  const safe = Math.max(1, Math.min(5, d || 3))
  return <span className="text-warning text-[12px]">{'★'.repeat(safe)}{'☆'.repeat(5 - safe)}</span>
}

interface ItemCardProps {
  item: LessonItem
  index: number
  showStar?: boolean
  onToggleKey?: () => void
  showDeepAnalysis?: boolean
  deepAnalysisLoading?: boolean
  onRequestDeepAnalysis?: () => void
  showSimilar?: boolean
  similarLoading?: boolean
  onRequestSimilar?: () => void
  /** 教师手动校正 standard_answer（AI 偶尔会把 4/5 简化为 5、瞎猜空答案等） */
  onSaveAnswer?: (newAnswer: string) => void | Promise<void>
  /** 教师手动修题面（docx 转录可能把 P 误转录成 M，或留下题面里根本没有的 B' 等乱字符） */
  onSaveQuestionText?: (newText: string) => void | Promise<void>
  /** 单题 vision OCR：把题面所有公式 PNG 调 AI 识别成纯文字回填 */
  onOcr?: () => void | Promise<void>
  ocrLoading?: boolean
  /** 单题"AI 补答案"——gpt-5.5（失败 fallback Mimo）单独问这道题答案 */
  onFillAnswer?: () => void | Promise<void>
  fillAnsLoading?: boolean
}

function ItemCard({ item, index, showStar, onToggleKey, showDeepAnalysis, deepAnalysisLoading, onRequestDeepAnalysis, showSimilar, similarLoading, onRequestSimilar, onSaveAnswer, onSaveQuestionText, onOcr, ocrLoading, onFillAnswer, fillAnsLoading }: ItemCardProps) {
  const [open, setOpen] = useState(true)
  const [editingAnswer, setEditingAnswer] = useState(false)
  const [draftAnswer, setDraftAnswer] = useState(item.standard_answer || '')
  const [editingQt, setEditingQt] = useState(false)
  const [draftQt, setDraftQt] = useState(item.question_text)
  // 题面碎片化检测——占位符过多时 AI 解析必然瞎写，禁用按钮 + 给警告
  const frag = analyzeQuestionFragmentation(item.question_text)
  return (
    <div className="bg-white border border-n-200 rounded-lg overflow-hidden">
      <div className="w-full flex items-start gap-3 px-4 py-3 hover:bg-n-50">
        <button onClick={() => setOpen(o => !o)} className="shrink-0 mt-0.5 w-6 h-6 rounded bg-teacher-soft text-teacher text-[12px] font-bold flex items-center justify-center">
          {index + 1}
        </button>
        <div className="min-w-0 flex-1" onClick={() => { if (!editingQt) setOpen(o => !o) }} style={{ cursor: editingQt ? 'auto' : 'pointer' }}>
          {editingQt && onSaveQuestionText ? (
            <div onClick={(e) => e.stopPropagation()} className="space-y-1.5">
              <textarea
                value={draftQt}
                onChange={(e) => setDraftQt(e.target.value)}
                rows={Math.min(15, Math.max(4, draftQt.split('\n').length + 1))}
                className="w-full px-2 py-1.5 rounded border border-teacher/40 text-[13px] text-n-900 leading-relaxed outline-none focus:border-teacher resize-y font-mono"
                placeholder="题面文本（可清掉乱字符如 M、B'CE 等，markdown image ![公式](url) 保留即可）"
                autoFocus
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => { onSaveQuestionText?.(draftQt); setEditingQt(false) }}
                  className="inline-flex items-center gap-1 px-2.5 h-7 rounded bg-teacher text-white text-[12px] hover:opacity-90"
                >保存题面</button>
                <button
                  type="button"
                  onClick={() => { setDraftQt(item.question_text); setEditingQt(false) }}
                  className="inline-flex items-center gap-1 px-2.5 h-7 rounded border border-n-200 text-n-500 text-[12px] hover:bg-n-50"
                >取消</button>
                <span className="text-[11px] text-n-400">提示：用纯文字补全题面后，AI 解析会更准</span>
              </div>
            </div>
          ) : (
            <QuestionText
              text={item.question_text}
              className="block text-[13.5px] text-n-900 whitespace-pre-wrap break-words leading-relaxed"
              imgClassName="my-2 max-w-full max-h-[460px] w-auto h-auto rounded border border-n-200 object-contain"
            />
          )}
          <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
            {item.knowledge_point ? (
              <span className="inline-flex items-center px-2 h-5 rounded-full bg-teacher-soft text-teacher text-[11px]">
                {item.knowledge_point}
              </span>
            ) : null}
            <DifficultyStars d={item.difficulty} />
            {/* 答案行：默认显示；onSaveAnswer 提供时可点"编辑"切换 input 模式 */}
            {editingAnswer && onSaveAnswer ? (
              <span
                className="inline-flex items-center gap-1 text-[11.5px]"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-n-500">答案：</span>
                <input
                  type="text"
                  value={draftAnswer}
                  onChange={(e) => setDraftAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onSaveAnswer?.(draftAnswer.trim())
                      setEditingAnswer(false)
                    } else if (e.key === 'Escape') {
                      setDraftAnswer(item.standard_answer || '')
                      setEditingAnswer(false)
                    }
                  }}
                  autoFocus
                  className="h-6 px-1.5 rounded border border-teacher/40 text-n-900 text-[12px] outline-none focus:border-teacher min-w-[80px] max-w-[240px]"
                  placeholder="如 4/5、A、x≠-1"
                />
                <button
                  type="button"
                  onClick={() => { onSaveAnswer?.(draftAnswer.trim()); setEditingAnswer(false) }}
                  className="px-1.5 h-6 rounded bg-teacher text-white text-[11px] hover:opacity-90"
                >保存</button>
                <button
                  type="button"
                  onClick={() => { setDraftAnswer(item.standard_answer || ''); setEditingAnswer(false) }}
                  className="px-1.5 h-6 rounded border border-n-200 text-n-500 text-[11px] hover:bg-n-50"
                >取消</button>
              </span>
            ) : (
              <span
                className="text-[11.5px] text-n-500 inline-flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                答案：
                {item.standard_answer
                  ? <span className="text-n-700">{item.standard_answer}</span>
                  : <span className="text-warning">（AI 未识别，请补充）</span>}
                {onFillAnswer && (!item.standard_answer || !item.standard_answer.trim()) ? (
                  <button
                    type="button"
                    onClick={onFillAnswer}
                    disabled={fillAnsLoading}
                    className="ml-0.5 px-1.5 h-5 rounded bg-ai-soft text-ai text-[11px] hover:opacity-80 inline-flex items-center gap-0.5 disabled:opacity-50"
                    title="用 gpt-5.5 单题问答案（失败自动 fallback Mimo）"
                  >
                    {fillAnsLoading ? <Loader2 size={10} className="animate-spin" /> : '🤖'}
                    {fillAnsLoading ? '识别中…' : 'AI 补'}
                  </button>
                ) : null}
                {onSaveAnswer ? (
                  <button
                    type="button"
                    onClick={() => { setDraftAnswer(item.standard_answer || ''); setEditingAnswer(true) }}
                    className="ml-0.5 text-n-400 hover:text-teacher underline decoration-dotted"
                    title="AI 偶尔会把 4/5 简化为 5 之类，点这里手动校正"
                  >编辑</button>
                ) : null}
              </span>
            )}
            {/* 编辑题面按钮（碎片化时高亮，否则淡显） */}
            {onSaveQuestionText && !editingQt ? (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setDraftQt(item.question_text); setEditingQt(true) }}
                className={`ml-1 text-[11.5px] underline decoration-dotted ${frag.isFragmented ? 'text-warning hover:text-warning font-medium' : 'text-n-400 hover:text-teacher'}`}
                title={frag.isFragmented
                  ? '题面公式占位过多，AI 会瞎写——点这里把题面补成纯文字'
                  : '修正题面（docx 转录如有乱字符可在这里改）'}
              >
                {frag.isFragmented ? '⚠️ 编辑题面' : '编辑题面'}
              </button>
            ) : null}
          </div>
        </div>
        {showStar && (
          <button
            onClick={onToggleKey}
            className={`shrink-0 inline-flex items-center justify-center w-7 h-7 rounded ${
              item.is_key ? 'text-warning bg-warning-soft' : 'text-n-300 hover:text-warning hover:bg-warning-soft'
            }`}
            title={item.is_key ? '取消重点' : '标记为代讲重点题'}
          >
            <Star size={15} fill={item.is_key ? 'currentColor' : 'none'} />
          </button>
        )}
        <button onClick={() => setOpen(o => !o)} className="shrink-0 mt-0.5 w-6 h-6 inline-flex items-center justify-center text-n-400">
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>
      {open && (
        <div className="border-t border-n-100 bg-n-50/50 px-4 py-3 space-y-3">
          {item.teaching_focus ? (
            <Section title="讲解重点" tone="focus">{item.teaching_focus}</Section>
          ) : null}
          {item.common_mistakes && item.common_mistakes.length > 0 ? (
            <div>
              <div className="text-[11.5px] font-medium text-danger mb-1">学生易错点</div>
              <ul className="space-y-0.5 text-[12.5px] text-n-700 leading-relaxed">
                {item.common_mistakes.map((m, i) => (
                  <li key={i} className="flex gap-1.5">
                    <span className="text-danger/60 shrink-0">·</span>
                    <span>{m}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {item.suggested_approach ? (
            <Section title="建议讲解思路" tone="approach">{item.suggested_approach}</Section>
          ) : null}

          {showDeepAnalysis && (
            <div className="pt-2 border-t border-n-200">
              {/* 碎片化提示：题面占位符过多 AI 会瞎写。给出"一键 AI 识别"按钮（推荐）+ 手动编辑兜底 */}
              {frag.isFragmented ? (
                <div className="rounded-md border border-warning/40 bg-warning-soft px-2.5 py-2 text-[12px] text-warning leading-relaxed">
                  ⚠️ 这道题题面有 {frag.placeholders} 个公式 / 占位符，纯文字描述只有 {frag.readableChineseChars} 字——
                  AI 看不到公式图片内容，强行生成解析会"瞎补变量"。
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {onOcr ? (
                      <button
                        onClick={onOcr}
                        disabled={ocrLoading}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-warning text-white text-[12px] hover:opacity-90 disabled:opacity-50"
                        title="用 vision AI 把这道题所有公式 PNG 识别成纯文字回填——之后就能正常生成解析"
                      >
                        {ocrLoading ? <Loader2 size={11} className="animate-spin" /> : '🤖'}
                        {ocrLoading ? '识别中…' : '一键 AI 识别公式'}
                      </button>
                    ) : null}
                    <span className="text-[11.5px] text-warning/80">推荐 · 或手动点"⚠️ 编辑题面"补全</span>
                  </div>
                </div>
              ) : item.deep_analysis ? (
                <div>
                  <div className="text-[11.5px] font-medium text-ai mb-1 inline-flex items-center gap-1">
                    <Sparkles size={11} /> AI 深度解析
                  </div>
                  <div className="text-[12.5px] text-n-800 leading-relaxed rounded-md border border-ai/30 bg-ai-soft px-2.5 py-2 whitespace-pre-wrap">
                    {item.deep_analysis}
                  </div>
                  <button
                    onClick={onRequestDeepAnalysis}
                    disabled={deepAnalysisLoading}
                    className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] text-n-500 hover:text-ai"
                  >
                    {deepAnalysisLoading ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                    {deepAnalysisLoading ? '重新生成中…' : '重新生成'}
                  </button>
                </div>
              ) : (
                <button
                  onClick={onRequestDeepAnalysis}
                  disabled={deepAnalysisLoading}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-ai/30 text-[12.5px] text-ai hover:bg-ai-soft disabled:opacity-50"
                >
                  {deepAnalysisLoading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                  {deepAnalysisLoading ? 'AI 深度解析中…' : 'AI 深度解析'}
                </button>
              )}
            </div>
          )}

          {showSimilar && (
            <div className="pt-2 border-t border-n-200">
              {frag.isFragmented && !(item.similar_questions && item.similar_questions.length > 0) ? (
                <div className="rounded-md border border-warning/40 bg-warning-soft px-2.5 py-2 text-[12px] text-warning leading-relaxed">
                  ⚠️ 题面公式占位过多（{frag.placeholders} 个 vs {frag.readableChineseChars} 字可读），AI 出同类题会照搬题面里的乱字符。请先点上方"编辑题面"补全后再生成。
                </div>
              ) : item.similar_questions && item.similar_questions.length > 0 ? (
                <div>
                  <div className="text-[11.5px] font-medium text-ai mb-1.5 inline-flex items-center gap-1">
                    <Sparkles size={11} /> AI 同类题（{item.similar_questions.length} 道）
                  </div>
                  <ol className="space-y-2.5 text-[12.5px] text-n-800 leading-relaxed">
                    {item.similar_questions.map((sq, i) => (
                      <li key={i} className="rounded-md border border-ai/20 bg-ai-soft/40 px-2.5 py-2">
                        <div className="font-medium text-n-900 mb-1">{i + 1}. {sq.question_text}</div>
                        {sq.question_type === 'choice' && sq.options.length > 0 && (
                          <div className="space-y-0.5 mb-1.5">
                            {sq.options.map((opt, oi) => {
                              // 兼容 AI 偶尔输出 "A. xxx" / "A、xxx" 自带字母前缀的情况，统一脱掉
                              const cleaned = opt.replace(/^\s*[A-Da-d][.．、:：)）]\s*/, '')
                              return (
                                <div key={oi} className="text-n-700">
                                  {String.fromCharCode(65 + oi)}. {cleaned}
                                </div>
                              )
                            })}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
                          <span className="text-n-500">答案：<span className="text-n-800 font-medium">{sq.standard_answer}</span></span>
                          {typeof sq.difficulty === 'number' && (
                            <span className="text-warning">{'★'.repeat(Math.max(1, Math.min(5, sq.difficulty)))}{'☆'.repeat(5 - Math.max(1, Math.min(5, sq.difficulty)))}</span>
                          )}
                        </div>
                        {sq.explanation ? (
                          <div className="mt-1 text-[11.5px] text-n-600 leading-relaxed">解析：{sq.explanation}</div>
                        ) : null}
                      </li>
                    ))}
                  </ol>
                  <button
                    onClick={onRequestSimilar}
                    disabled={similarLoading}
                    className="mt-2 inline-flex items-center gap-1 text-[11.5px] text-n-500 hover:text-ai"
                  >
                    {similarLoading ? <Loader2 size={11} className="animate-spin" /> : <Sparkles size={11} />}
                    {similarLoading ? '重新生成中…' : '重新生成'}
                  </button>
                </div>
              ) : (
                <button
                  onClick={onRequestSimilar}
                  disabled={similarLoading}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-ai/30 text-[12.5px] text-ai hover:bg-ai-soft disabled:opacity-50"
                >
                  {similarLoading ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                  {similarLoading ? 'AI 出题中…' : '生成同类题'}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Section({ title, tone, children }: { title: string; tone: 'focus' | 'approach'; children: React.ReactNode }) {
  const colors = tone === 'focus'
    ? 'text-warning border-warning/30 bg-warning-soft'
    : 'text-teacher border-teacher/30 bg-teacher-soft'
  return (
    <div>
      <div className={`text-[11.5px] font-medium mb-1 ${tone === 'focus' ? 'text-warning' : 'text-teacher'}`}>{title}</div>
      <div className={`text-[12.5px] text-n-800 leading-relaxed rounded-md border ${colors} px-2.5 py-1.5`}>{children}</div>
    </div>
  )
}
