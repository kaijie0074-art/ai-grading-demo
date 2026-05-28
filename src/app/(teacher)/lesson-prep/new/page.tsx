'use client'

import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Upload, BookOpen, Sparkles, AlertCircle, RotateCcw, ChevronDown, ChevronUp, Printer, FileText, Check, Save, ArrowLeft, Loader2, Users } from 'lucide-react'
import QuestionText from '@/components/ui/QuestionText'
import { useApi } from '@/hooks/useApi'
import { useFileDrop } from '@/hooks/useFileDrop'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'

interface ClassListItem { id: number; name: string }

interface LessonItem {
  question_text: string
  knowledge_point: string
  standard_answer: string
  difficulty: number
  teaching_focus: string
  common_mistakes: string[]
  suggested_approach: string
}

interface Meta {
  subject: string
  grade: string
  material_type: string
}

const MATERIAL_TYPE_LABEL: Record<string, string> = {
  exam: '试卷 / 习题',
  textbook: '教材 / 知识资料',
  notes: '笔记 / 讲义',
}

function DifficultyStars({ d }: { d: number }) {
  const safe = Math.max(1, Math.min(5, d || 3))
  return <span className="text-warning text-[12px]">{'★'.repeat(safe)}{'☆'.repeat(5 - safe)}</span>
}

function ItemCard({ item, index }: { item: LessonItem; index: number }) {
  const [open, setOpen] = useState(true)
  return (
    <div className="bg-white border border-n-200 rounded-lg overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-start gap-3 px-4 py-3 hover:bg-n-50 text-left"
      >
        <span className="shrink-0 mt-0.5 w-6 h-6 rounded bg-teacher-soft text-teacher text-[12px] font-bold flex items-center justify-center">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <QuestionText
            text={item.question_text}
            className="block text-[13.5px] text-n-900 whitespace-pre-wrap break-words leading-relaxed"
            imgClassName="my-2 max-w-full max-h-[460px] w-auto h-auto rounded border border-n-200 object-contain"
          />
          <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
            {item.knowledge_point ? (
              <span className="inline-flex items-center px-2 h-5 rounded-full bg-teacher-soft text-teacher text-[11px]">
                {item.knowledge_point}
              </span>
            ) : null}
            <DifficultyStars d={item.difficulty} />
            {item.standard_answer ? (
              <span className="text-[11.5px] text-n-500">答案：<span className="text-n-700">{item.standard_answer}</span></span>
            ) : null}
          </div>
        </div>
        {open ? <ChevronUp size={16} className="text-n-400 mt-1.5" /> : <ChevronDown size={16} className="text-n-400 mt-1.5" />}
      </button>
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

export default function LessonPrepPage() {
  const toast = useToast()
  const router = useRouter()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const answerFileRef = useRef<HTMLInputElement>(null)
  // 上传材料：支持多个文件（同一份试卷的多页），解析时合并成一份
  const [files, setFiles] = useState<File[]>([])
  const [parsing, setParsing] = useState(false)
  const [error, setError] = useState('')
  const [meta, setMeta] = useState<Meta | null>(null)
  const [summary, setSummary] = useState('')
  const [items, setItems] = useState<LessonItem[]>([])
  // 班级
  const { data: classes = [] } = useApi<ClassListItem[]>('/api/classes')
  const [classId, setClassId] = useState<number | null>(null)
  // 答案/解析文档（可选）—— 解析出来当作 AI 上下文 + 存到 answer_key
  const [answerFile, setAnswerFile] = useState<File | null>(null)
  const [answerKey, setAnswerKey] = useState<Record<string, string> | null>(null)
  const [answerExtracting, setAnswerExtracting] = useState(false)
  const [answerMsg, setAnswerMsg] = useState('')
  // 教师笔记
  const [teacherNotes, setTeacherNotes] = useState('')
  // 保存
  const [saving, setSaving] = useState(false)

  // 模式：upload = 上传文档让 AI 解析；note = 直接写笔记不走 AI
  const [mode, setMode] = useState<'upload' | 'note'>('upload')
  // 纯笔记模式的标题（替代 paper_name）
  const [noteTitle, setNoteTitle] = useState('')
  const [noteBody, setNoteBody] = useState('')

  const handleSaveNote = async () => {
    if (!noteTitle.trim()) { setError('请填一个标题'); return }
    setSaving(true)
    setError('')
    try {
      const className = classes.find(c => c.id === classId)?.name || ''
      const data = await apiSend<{ id: number }>('/api/lesson-preps', 'POST', {
        paper_name: noteTitle.trim(),
        subject: '',
        grade: '',
        material_type: 'note',
        lesson_summary: noteBody,
        items: [],
        answer_key: null,
        teacher_notes: '',
        class_id: classId,
        class_name: className,
      })
      router.push(`/lesson-prep/${data.id}`)
    } catch (err) {
      setError(errorMessage(err, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  // 追加文件（拖入 / 选择都走这里），不覆盖已选的
  const addFiles = (incoming: File[]) => {
    if (incoming.length === 0) return
    setFiles(prev => [...prev, ...incoming])
    setError('')
    setMeta(null)
    setSummary('')
    setItems([])
  }
  const removeFile = (idx: number) => {
    setFiles(prev => prev.filter((_, i) => i !== idx))
  }
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addFiles(Array.from(e.target.files))
    e.target.value = ''
  }

  const handleReset = () => {
    setFiles([])
    setError('')
    setMeta(null)
    setSummary('')
    setItems([])
    setAnswerKey(null)
    setAnswerFile(null)
    setAnswerMsg('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (answerFileRef.current) answerFileRef.current.value = ''
  }

  // 上传答案 / 解析文档（可选）：先抽答案 → 作为 AI 参考
  const handleAnswerUpload = async (f: File) => {
    setAnswerFile(f)
    setAnswerExtracting(true)
    setAnswerMsg('')
    setError('')
    try {
      const fd = new FormData()
      fd.append('file', f)
      const res = await fetch('/api/answer-sheets/parse-answers', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '答案提取失败')
      const ak = (data.answers || {}) as Record<string, string>
      setAnswerKey(ak)
      setAnswerMsg(`提取到 ${Object.keys(ak).length} 道题答案，将作为 AI 解析的参考`)
    } catch (err) {
      setError(errorMessage(err, '答案提取失败'))
    } finally {
      setAnswerExtracting(false)
    }
  }

  const handleParse = async () => {
    if (files.length === 0) { setError('请选择文件'); return }
    setParsing(true)
    setError('')
    setMeta(null)
    setSummary('')
    setItems([])
    try {
      const fd = new FormData()
      // 多份文件按页顺序一起传，后端会合并成一份材料解析
      for (const f of files) fd.append('file', f)
      if (answerKey && Object.keys(answerKey).length > 0) {
        fd.append('answer_key', JSON.stringify(answerKey))
      }
      const res = await fetch('/api/lesson-prep/parse', { method: 'POST', body: fd })
      if (!res.ok || !res.body) {
        let msg = '解析失败'
        try { msg = (await res.json()).error || msg } catch { /* keep default */ }
        throw new Error(msg)
      }
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      let streamErr = ''
      // 同步累积到局部变量——解析结束后用它们自动保存（闭包里的 React state 是旧值）
      const collectedItems: LessonItem[] = []
      let collectedSummary = ''
      let collectedMeta: { subject: string; grade: string; material_type: string } | null = null
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buf += decoder.decode(value, { stream: true })
        const events = buf.split('\n\n')
        buf = events.pop() || ''
        for (const block of events) {
          if (!block.trim()) continue
          const eMatch = block.match(/event:\s*([^\n]+)/)
          const dMatch = block.match(/data:\s*([\s\S]+)/)
          if (!eMatch || !dMatch) continue
          const ev = eMatch[1].trim()
          let data: { new?: LessonItem[]; text?: string; message?: string; subject?: string; grade?: string; material_type?: string; total?: number; key?: string; standard_answer?: string } = {}
          try { data = JSON.parse(dMatch[1].trim()) } catch { continue }
          if (ev === 'meta') {
            collectedMeta = { subject: data.subject || '', grade: data.grade || '', material_type: data.material_type || '' }
            setMeta(collectedMeta)
          } else if (ev === 'summary' && typeof data.text === 'string') {
            collectedSummary = data.text
            setSummary(data.text)
          } else if (ev === 'items' && Array.isArray(data.new)) {
            collectedItems.push(...(data.new as LessonItem[]))
            setItems(prev => [...prev, ...(data.new as LessonItem[])])
          } else if (ev === 'answer_fill' && typeof data.key === 'string' && typeof data.standard_answer === 'string') {
            // Mimo 没识别出答案，gpt-5.5 单题补——按 key（question_text 前 60 字）匹配 item，更新 standard_answer
            const targetKey = data.key
            const newAns = data.standard_answer
            // 更新 collectedItems（用于保存到 db）
            for (const it of collectedItems) {
              if (it.question_text.slice(0, 60) === targetKey && (!it.standard_answer || !it.standard_answer.trim())) {
                it.standard_answer = newAns
              }
            }
            // 同步 setItems 让 UI 重渲染
            setItems(prev => prev.map(it =>
              it.question_text.slice(0, 60) === targetKey && (!it.standard_answer || !it.standard_answer.trim())
                ? { ...it, standard_answer: newAns }
                : it
            ))
          } else if (ev === 'warning' && data.message) {
            // 后端报警：漏题、fallback 全失败等。弹 toast 让教师知道，不阻塞流程
            toast(`⚠️ ${data.message}`, 'info')
          } else if (ev === 'error') {
            streamErr = data.message || '解析失败'
          }
        }
      }
      if (streamErr) throw new Error(streamErr)

      // 解析完成 → 自动保存为备课记录，并跳到详情页：此后刷新不会丢
      if (collectedItems.length > 0 || collectedSummary) {
        try {
          const paper_name =
            (files[0]?.name || '').replace(/\.(pdf|docx|jpe?g|png|webp)$/i, '') || '未命名备课'
          const className = classes.find(c => c.id === classId)?.name || ''
          const saved = await apiSend<{ id: number }>('/api/lesson-preps', 'POST', {
            paper_name,
            subject: collectedMeta?.subject || '',
            grade: collectedMeta?.grade || '',
            material_type: collectedMeta?.material_type || '',
            lesson_summary: collectedSummary,
            items: collectedItems,
            answer_key: answerKey,
            teacher_notes: teacherNotes,
            class_id: classId,
            class_name: className,
          })
          router.push(`/lesson-prep/${saved.id}?created=1`)
          return
        } catch (saveErr) {
          // 自动保存失败：保留解析结果，用户可点下方「保存到备课记录」手动重试
          setError(errorMessage(saveErr, '自动保存失败，请点下方「保存到备课记录」手动保存'))
        }
      }
    } catch (err: unknown) {
      setError(errorMessage(err, '解析失败，请稍后重试'))
    } finally {
      setParsing(false)
    }
  }

  const handleSave = async () => {
    if (items.length === 0 && !summary) { setError('还没有解析结果，先上传文档解析'); return }
    setSaving(true)
    setError('')
    try {
      const paper_name = (files[0]?.name || '').replace(/\.(pdf|docx|jpe?g|png|webp)$/i, '') || '未命名备课'
      const className = classes.find(c => c.id === classId)?.name || ''
      const data = await apiSend<{ id: number }>('/api/lesson-preps', 'POST', {
        paper_name,
        subject: meta?.subject || '',
        grade: meta?.grade || '',
        material_type: meta?.material_type || '',
        lesson_summary: summary,
        items,
        answer_key: answerKey,
        teacher_notes: teacherNotes,
        class_id: classId,
        class_name: className,
      })
      router.push(`/lesson-prep/${data.id}`)
    } catch (err) {
      setError(errorMessage(err, '保存失败'))
    } finally {
      setSaving(false)
    }
  }

  const hasResult = !!meta || !!summary || items.length > 0

  // 支持从微信 / 桌面直接拖文件进上传区
  const fileDrop = useFileDrop(dropped => {
    addFiles(dropped)
  }, parsing)
  const answerDrop = useFileDrop(files => {
    if (files[0]) handleAnswerUpload(files[0])
  }, answerExtracting)

  return (
    <main className="min-h-screen bg-n-50 py-8 print:bg-white print:py-0">
      <div className="max-w-5xl mx-auto px-4 print:max-w-none print:px-0">
        {/* 顶部 */}
        <div className="flex items-center justify-between mb-6 print:hidden">
          <div>
            <Link href="/lesson-prep" className="inline-flex items-center gap-1 text-[13px] text-n-500 hover:text-n-700 mb-1">
              <ArrowLeft size={14} /> 返回列表
            </Link>
            <h1 className="text-2xl font-bold text-n-900 inline-flex items-center gap-2">
              <BookOpen size={22} className="text-teacher" /> 新建备课
            </h1>
            <p className="text-sm text-n-500 mt-1">上传试卷或教学资料，AI 从教师视角给出讲解重点、学生易错点和教学建议</p>
          </div>
          {hasResult && !parsing ? (
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded bg-teacher text-white text-[13px] hover:opacity-90 disabled:bg-n-300"
              >
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {saving ? '保存中…' : '保存到备课记录'}
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded border border-n-200 text-[13px] text-n-700 hover:bg-n-100"
              >
                <Printer size={14} /> 打印
              </button>
              <button
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3 h-9 rounded border border-n-200 text-[13px] text-n-700 hover:bg-n-100"
              >
                <RotateCcw size={14} /> 重新上传
              </button>
            </div>
          ) : null}
        </div>

        {/* 模式切换 tab */}
        {!hasResult && (
          <div className="mb-4 inline-flex rounded-lg border border-n-200 bg-white p-1 print:hidden">
            <button
              onClick={() => setMode('upload')}
              className={`px-4 h-8 rounded text-[13px] font-medium transition-colors ${
                mode === 'upload' ? 'bg-teacher text-white' : 'text-n-600 hover:text-n-900'
              }`}
            >
              📄 上传文档 · AI 解析
            </button>
            <button
              onClick={() => setMode('note')}
              className={`px-4 h-8 rounded text-[13px] font-medium transition-colors ${
                mode === 'note' ? 'bg-teacher text-white' : 'text-n-600 hover:text-n-900'
              }`}
            >
              ✏️ 直接写笔记
            </button>
          </div>
        )}

        {/* 纯笔记模式：不走 AI，只存标题 + 正文 + 班级 */}
        {!hasResult && mode === 'note' && (
          <div className="bg-white rounded-lg border border-n-200 p-5 mb-4 print:hidden space-y-4">
            <div>
              <label className="block text-[12px] font-medium text-n-700 mb-1.5">标题 <span className="text-danger">*</span></label>
              <input
                value={noteTitle}
                onChange={e => setNoteTitle(e.target.value)}
                placeholder="例如：周五五年级小班 · 多边形内角和复习"
                className="w-full h-9 px-3 rounded border border-n-200 text-[13.5px] focus:border-teacher outline-none"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-n-700 mb-1.5 inline-flex items-center gap-1">
                <Users size={13} className="text-n-400" /> 关联班级 <span className="text-n-400 text-[11px]">（可选）</span>
              </label>
              <select
                value={classId ?? ''}
                onChange={e => setClassId(e.target.value ? parseInt(e.target.value) : null)}
                className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
              >
                <option value="">不关联班级</option>
                {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-n-700 mb-1.5 inline-flex items-center gap-1">
                <FileText size={13} className="text-n-400" /> 笔记内容
              </label>
              <textarea
                value={noteBody}
                onChange={e => setNoteBody(e.target.value)}
                placeholder="随手记一记：今天要讲的重点、临时想到的例题、家长沟通要点、上节课遗留问题…"
                rows={10}
                className="w-full px-3 py-2 rounded border border-n-200 text-[13.5px] focus:border-teacher outline-none resize-y leading-relaxed"
              />
              <p className="mt-1.5 text-[11.5px] text-n-400">保存后会进备课列表，随时可以回去编辑、或者把它升级成 AI 解析的备课。</p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={handleSaveNote}
                disabled={saving || !noteTitle.trim()}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-teacher text-white text-[13.5px] hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {saving ? '保存中…' : '保存备课笔记'}
              </button>
            </div>
          </div>
        )}

        {/* 班级 + 答案文档上传 */}
        {!hasResult && mode === 'upload' && (
          <div className="bg-white rounded-lg border border-n-200 p-5 mb-4 print:hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* 班级选择 */}
              <div>
                <label className="block text-[12px] font-medium text-n-700 mb-1.5 inline-flex items-center gap-1">
                  <Users size={13} className="text-n-400" /> 关联班级 <span className="text-n-400 text-[11px]">（可选，便于按班级归档）</span>
                </label>
                <select
                  value={classId ?? ''}
                  onChange={e => setClassId(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
                >
                  <option value="">不关联班级</option>
                  {classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              {/* 答案/解析文档 */}
              <div>
                <label className="block text-[12px] font-medium text-n-700 mb-1.5 inline-flex items-center gap-1">
                  <FileText size={13} className="text-n-400" /> 答案 / 解析文档 <span className="text-n-400 text-[11px]">（可选，作为 AI 解析的参考）</span>
                </label>
                <div className="flex gap-2">
                  <button
                    {...answerDrop.dropHandlers}
                    onClick={() => answerFileRef.current?.click()}
                    disabled={answerExtracting}
                    className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded border border-dashed text-[12.5px] text-n-700 transition-colors disabled:bg-n-50 ${
                      answerDrop.dragging
                        ? 'border-teacher border-solid bg-teacher-soft'
                        : 'border-teacher/30 hover:border-teacher hover:bg-teacher-soft'
                    }`}
                  >
                    {answerExtracting ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                    {answerDrop.dragging
                      ? '松开即可上传'
                      : answerExtracting
                        ? '提取中…'
                        : answerFile?.name || '上传答案 / 解析（可拖入）'}
                  </button>
                  <input
                    ref={answerFileRef}
                    type="file"
                    accept=".pdf,.docx,image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0]
                      if (f) handleAnswerUpload(f)
                    }}
                  />
                </div>
                {answerMsg ? (
                  <p className="mt-1 text-[11.5px] text-success inline-flex items-center gap-1"><Check size={11} /> {answerMsg}</p>
                ) : null}
              </div>
            </div>
          </div>
        )}

        {/* 上传区 */}
        {!hasResult && mode === 'upload' && (
          <div className="bg-white rounded-lg border border-n-200 p-6 mb-6 print:hidden">
            <h2 className="text-base font-bold text-n-900 mb-3">上传材料</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
              <label
                {...fileDrop.dropHandlers}
                className={`md:col-span-2 flex items-center gap-3 px-4 py-3 border-2 border-dashed rounded-lg transition-colors cursor-pointer ${
                  fileDrop.dragging ? 'border-teacher bg-teacher-soft' : 'border-teacher/30 hover:border-teacher hover:bg-teacher-soft'
                }`}
              >
                <Upload className="w-6 h-6 text-teacher/70 shrink-0" />
                <span className="text-sm text-n-600 truncate">
                  {fileDrop.dragging
                    ? '松开即可添加'
                    : files.length > 0
                      ? `已选 ${files.length} 个文件，可继续添加`
                      : '点击选择，或把文件从微信 / 桌面拖进来（可多个 / 多页）'}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,image/*"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                  disabled={parsing}
                />
              </label>
              <div className="flex gap-2">
                <button
                  onClick={handleParse}
                  disabled={files.length === 0 || parsing}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-teacher text-white text-sm font-medium rounded-lg hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                >
                  <Sparkles size={15} /> AI 解析备课
                </button>
                {files.length > 0 && !parsing ? (
                  <button
                    onClick={handleReset}
                    className="px-3 py-2 border border-n-300 text-n-700 text-sm rounded-lg hover:bg-n-50"
                  >
                    清空
                  </button>
                ) : null}
              </div>
            </div>

            {/* 已选文件列表：多页按顺序合并成一份解析 */}
            {files.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {files.length > 1 && (
                  <p className="text-[11.5px] text-n-500">
                    这 {files.length} 个文件会按下面的顺序合并成「同一份材料」一起解析。
                  </p>
                )}
                {files.map((f, i) => (
                  <div
                    key={`${f.name}-${i}`}
                    className="flex items-center gap-2 px-3 py-1.5 bg-n-50 border border-n-200 rounded-md text-[12.5px]"
                  >
                    <span className="font-mono text-n-400 shrink-0">{i + 1}</span>
                    <FileText size={13} className="text-teacher shrink-0" />
                    <span className="flex-1 min-w-0 truncate text-n-700">{f.name}</span>
                    <span className="text-n-400 shrink-0">{(f.size / 1024).toFixed(0)} KB</span>
                    {!parsing && (
                      <button
                        onClick={() => removeFile(i)}
                        className="shrink-0 text-n-400 hover:text-danger"
                        aria-label="移除"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-[12px] text-n-500">
              支持试卷、习题集、教学讲义；AI 会逐题分析考点、讲解重点、学生易错点，并给出建议讲解思路。
            </p>
          </div>
        )}

        {/* 错误 */}
        {error && (
          <div className="mb-4 bg-danger-soft border border-danger/30 rounded-lg p-3 inline-flex items-start gap-2 print:hidden">
            <AlertCircle size={15} className="shrink-0 mt-0.5 text-danger" />
            <p className="text-danger text-sm">{error}</p>
          </div>
        )}

        {/* 流式状态 */}
        {parsing && (
          <div className="mb-4 bg-white border border-n-200 rounded-lg p-3 inline-flex items-center gap-3 print:hidden">
            <div className="w-4 h-4 border-2 border-teacher/30 border-t-teacher rounded-full animate-spin"></div>
            <p className="text-n-700 text-[13px]">
              {items.length > 0
                ? `AI 正在分析… 已批注 ${items.length} 条`
                : summary
                  ? 'AI 已给出整体备课思路，正在逐条批注…'
                  : 'AI 正在阅读材料，请稍候…'}
            </p>
          </div>
        )}

        {/* 概要卡 */}
        {(meta || summary) && (
          <div className="bg-white border border-n-200 rounded-lg p-5 mb-4">
            {meta ? (
              <div className="flex flex-wrap gap-2 mb-3">
                {meta.subject ? (
                  <span className="inline-flex items-center h-6 px-2 rounded bg-teacher-soft text-teacher text-[12px]">{meta.subject}</span>
                ) : null}
                {meta.grade ? (
                  <span className="inline-flex items-center h-6 px-2 rounded bg-n-100 text-n-700 text-[12px]">{meta.grade}</span>
                ) : null}
                {meta.material_type ? (
                  <span className="inline-flex items-center h-6 px-2 rounded bg-n-100 text-n-700 text-[12px]">
                    {MATERIAL_TYPE_LABEL[meta.material_type] || meta.material_type}
                  </span>
                ) : null}
              </div>
            ) : null}
            {summary ? (
              <div>
                <div className="text-[12.5px] font-medium text-teacher mb-1.5">整体备课思路</div>
                <p className="text-[13.5px] text-n-800 leading-relaxed whitespace-pre-wrap">{summary}</p>
              </div>
            ) : null}
          </div>
        )}

        {/* 题目 / 要点列表 */}
        {items.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-n-800">
              {parsing ? `已批注 ${items.length} 条（解析中…）` : `逐条批注（共 ${items.length} 条）`}
            </h3>
            {items.map((item, i) => <ItemCard key={i} index={i} item={item} />)}
          </div>
        )}

        {/* 教师自留笔记 + 保存按钮 */}
        {hasResult && !parsing && (
          <div className="bg-white border border-n-200 rounded-lg p-5 mt-5 print:hidden">
            <label className="block text-[13px] font-medium text-n-800 mb-2 inline-flex items-center gap-1.5">
              <FileText size={14} className="text-teacher" /> 备课笔记 <span className="text-n-400 text-[11px] font-normal">（自留，保存后随时可改）</span>
            </label>
            <textarea
              value={teacherNotes}
              onChange={e => setTeacherNotes(e.target.value)}
              placeholder="记录课堂安排、讲解顺序、要补充的例题、本班特殊情况……"
              rows={4}
              className="w-full px-3 py-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none resize-y"
            />
            <div className="mt-3 flex justify-end">
              <button
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-lg bg-teacher text-white text-[13.5px] hover:opacity-90 disabled:bg-n-300"
              >
                {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {saving ? '保存中…' : '保存到备课记录'}
              </button>
            </div>
          </div>
        )}

        {/* 空状态（解析完成但没识别出题目） */}
        {!parsing && !error && meta && items.length === 0 && !summary && (
          <div className="bg-white border border-n-200 rounded-lg p-8 text-center">
            <p className="text-n-500 text-sm">未能从这份材料中识别出题目或要点，请检查文档内容</p>
          </div>
        )}
      </div>
    </main>
  )
}
