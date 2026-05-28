'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, AlertCircle, Loader2, Sparkles, Check } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiSend, errorMessage } from '@/lib/api-client'
import { DEFAULT_CONFIG, type AnswerSheetConfig, type AnswerSheetQuestionType, type AnswerSheetQuestionGroup, type AnswerSheetStudent } from '@/lib/answer-sheet'
import { DRAFT_KEY, hasMeaningfulDraft, TYPE_OPTIONS, type ClassListItem, type StudentListItem } from './_components/shared'
import { DocumentImport } from './_components/DocumentImport'
import { ConfigForm } from './_components/ConfigForm'
import { SheetPreview } from './_components/SheetPreview'

/**
 * 新建答题卡：手动配置题型、生成可打印答题卡。纯入口容器，持有全部表单 state、
 * 副作用与提交逻辑；各区块 UI 拆分在 _components/ 下（原 762 行单文件）。
 */
export default function NewAnswerSheetPage() {
  const router = useRouter()
  const [cfg, setCfg] = useState<AnswerSheetConfig>(DEFAULT_CONFIG)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  // 迭代 2：按学生生成专属卡
  const [perStudent, setPerStudent] = useState(false)
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null)
  const [previewQr, setPreviewQr] = useState<string | null>(null)
  const { data: classesData } = useApi<ClassListItem[]>('/api/classes')
  const classes = Array.isArray(classesData) ? classesData : []
  const { data: studentsData, loading: loadingStudents } = useApi<StudentListItem[]>(
    perStudent && selectedClassId ? `/api/students?class_id=${selectedClassId}` : null,
  )
  const classStudents = perStudent && selectedClassId && Array.isArray(studentsData) ? studentsData : []
  // 草稿恢复提示
  const [draftRestored, setDraftRestored] = useState(false)
  const [hydrated, setHydrated] = useState(false)  // 避免 SSR 没填的初次 render 覆盖草稿

  // 草稿恢复：进页面时从 localStorage 读 + 设回 state
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY)
      if (raw) {
        const saved = JSON.parse(raw) as { cfg?: AnswerSheetConfig; perStudent?: boolean; selectedClassId?: number | null }
        if (saved.cfg) setCfg(saved.cfg)
        if (typeof saved.perStudent === 'boolean') setPerStudent(saved.perStudent)
        if (typeof saved.selectedClassId === 'number') setSelectedClassId(saved.selectedClassId)
        if (saved.cfg && hasMeaningfulDraft(saved.cfg)) setDraftRestored(true)
      }
    } catch { /* ignore */ }
    setHydrated(true)
  }, [])

  // 表单变化实时落盘（草稿写入 localStorage）。空草稿则清掉 key
  useEffect(() => {
    if (!hydrated) return
    try {
      if (hasMeaningfulDraft(cfg) || perStudent || selectedClassId) {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ cfg, perStudent, selectedClassId }))
      } else {
        localStorage.removeItem(DRAFT_KEY)
      }
    } catch { /* localStorage 满 / 被禁用 */ }
  }, [cfg, perStudent, selectedClassId, hydrated])

  const discardDraft = () => {
    try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
    setCfg(DEFAULT_CONFIG)
    setPerStudent(false)
    setSelectedClassId(null)
    setDraftRestored(false)
  }

  // 客户端生成预览 QR（仅显示用，保存后服务端会重新生成正式 QR）
  useEffect(() => {
    if (!cfg.show_qr) { setPreviewQr(null); return }
    import('qrcode').then(({ default: QRCode }) => {
      const payload = JSON.stringify({
        template_id: 'sheet_v1_preview',
        paper_name: cfg.paper_name || '(预览)',
        version: 'v1',
      })
      QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 1, width: 200 })
        .then(url => setPreviewQr(url))
        .catch(() => setPreviewQr(null))
    })
  }, [cfg.show_qr, cfg.paper_name])

  const update = <K extends keyof AnswerSheetConfig>(k: K, v: AnswerSheetConfig[K]) =>
    setCfg(prev => ({ ...prev, [k]: v }))

  const updateGroup = (idx: number, patch: Partial<AnswerSheetQuestionGroup>) =>
    setCfg(prev => ({
      ...prev,
      questions: prev.questions.map((g, i) => (i === idx ? { ...g, ...patch } : g)),
    }))

  const addGroup = () => {
    const last = cfg.questions[cfg.questions.length - 1]
    const nextStart = last ? last.end_no + 1 : 1
    const def = TYPE_OPTIONS[0]
    setCfg(prev => ({
      ...prev,
      questions: [
        ...prev.questions,
        { type: def.value, start_no: nextStart, end_no: nextStart + 4, options: def.defaultOptions },
      ],
    }))
  }

  const removeGroup = (idx: number) =>
    setCfg(prev => ({ ...prev, questions: prev.questions.filter((_, i) => i !== idx) }))

  const onTypeChange = (idx: number, type: AnswerSheetQuestionType) => {
    const def = TYPE_OPTIONS.find(t => t.value === type)
    updateGroup(idx, { type, options: def?.defaultOptions || ['A', 'B', 'C', 'D'] })
  }

  // 客户端轻校验（最终校验在服务端）
  const localError = useMemo(() => {
    if (!cfg.paper_name.trim()) return ''
    if (cfg.questions.length === 0) return '至少配置一类题型'
    for (let i = 0; i < cfg.questions.length; i++) {
      const g = cfg.questions[i]
      if (!Number.isInteger(g.start_no) || !Number.isInteger(g.end_no)) return `第 ${i + 1} 类题号必须是整数`
      if (g.start_no < 1) return `第 ${i + 1} 类起始题号必须 ≥ 1`
      if (g.start_no > g.end_no) return `第 ${i + 1} 类起始题号不能大于结束题号`
    }
    const sorted = [...cfg.questions].sort((a, b) => a.start_no - b.start_no)
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].start_no <= sorted[i - 1].end_no) {
        return `题号 ${sorted[i].start_no} 与前一组（${sorted[i - 1].start_no}-${sorted[i - 1].end_no}）重叠`
      }
    }
    const total = cfg.questions.reduce((s, g) => s + (g.end_no - g.start_no + 1), 0)
    if (total > 50) return `V1 单页最多 50 题，当前 ${total} 题`
    return ''
  }, [cfg])

  const handleImportFile = async (file: File) => {
    setImporting(true)
    setImportMsg('')
    setError('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/api/answer-sheets/parse-document', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '解析失败')
      const groups: AnswerSheetQuestionGroup[] = Array.isArray(data.groups) ? data.groups : []
      if (groups.length === 0) {
        setError('AI 没能识别出客观题，请检查文档或手动配置')
        return
      }
      // 总题数 > 50 截断（V1 限制），并提示
      let total = 0
      const trimmed: AnswerSheetQuestionGroup[] = []
      for (const g of groups) {
        const n = g.end_no - g.start_no + 1
        if (total + n > 50) {
          const room = 50 - total
          if (room <= 0) break
          trimmed.push({ ...g, end_no: g.start_no + room - 1 })
          total = 50
          break
        }
        trimmed.push(g)
        total += n
      }
      setCfg(prev => ({
        ...prev,
        paper_name: data.paper_name || prev.paper_name || file.name.replace(/\.(pdf|docx)$/i, ''),
        subject: data.subject || prev.subject || '',
        grade: data.grade || prev.grade || '',
        questions: trimmed,
      }))
      const cutMsg = total >= 50 && groups.length > trimmed.length ? '（已按 V1 上限 50 题截断）' : ''
      setImportMsg(`识别到 ${total} 道客观题，${trimmed.length} 个题组，已自动填入${cutMsg}。请检查后保存。`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '解析失败')
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async () => {
    setError('')
    if (!cfg.paper_name.trim()) { setError('试卷名称必填'); return }
    if (localError) { setError(localError); return }
    if (perStudent && !selectedClassId) { setError('请选择班级'); return }
    if (perStudent && classStudents.length === 0) { setError('该班级没有学生，无法生成专属卡'); return }
    setSubmitting(true)
    try {
      const className = perStudent ? classes.find(c => c.id === selectedClassId)?.name || '' : ''
      const students: AnswerSheetStudent[] = perStudent
        ? classStudents.map(s => ({
            id: s.id,
            name: s.name,
            class_name: className,
            student_no: s.student_no || undefined,
          }))
        : []
      const payload: AnswerSheetConfig = {
        ...cfg,
        class_id: perStudent ? selectedClassId : null,
        class_name: className,
        students,
      }
      const data = await apiSend<{ id: number }>('/api/answer-sheets', 'POST', payload)
      // 成功保存：清掉草稿
      try { localStorage.removeItem(DRAFT_KEY) } catch { /* ignore */ }
      router.push(`/answer-sheets/${data.id}`)
    } catch (err) {
      setError(errorMessage(err, '生成失败'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="min-h-screen bg-n-50 py-6">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex items-center justify-between mb-5">
          <div>
            <Link href="/answer-sheets" className="inline-flex items-center gap-1 text-[13px] text-n-500 hover:text-n-700 mb-1">
              <ArrowLeft size={14} /> 返回列表
            </Link>
            <h1 className="text-2xl font-bold text-n-900">生成答题卡</h1>
          </div>
        </div>

        {draftRestored && (
          <div className="mb-4 bg-info-soft border border-info/30 rounded-lg p-3 flex items-start gap-2.5">
            <Check size={15} className="shrink-0 mt-0.5 text-info" />
            <div className="flex-1 text-[13px] text-n-700">
              已恢复未保存的草稿。继续编辑保存即可，或
              <button onClick={discardDraft} className="text-info hover:underline mx-1">丢弃草稿</button>
              重新开始。
            </div>
            <button onClick={() => setDraftRestored(false)} className="text-n-400 hover:text-n-700 text-[12px] shrink-0">关闭</button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 左侧：表单 */}
          <div className="space-y-4">
            {/* 从文档导入（迭代方向 1） */}
            <DocumentImport
              importing={importing}
              importMsg={importMsg}
              fileInputRef={fileInputRef}
              onImportFile={handleImportFile}
            />

            <ConfigForm
              cfg={cfg}
              setCfg={setCfg}
              update={update}
              updateGroup={updateGroup}
              addGroup={addGroup}
              removeGroup={removeGroup}
              onTypeChange={onTypeChange}
              perStudent={perStudent}
              setPerStudent={setPerStudent}
              classes={classes}
              selectedClassId={selectedClassId}
              setSelectedClassId={setSelectedClassId}
              classStudents={classStudents}
              loadingStudents={loadingStudents}
            />

            {(error || localError) && (
              <div className="bg-danger-soft border border-danger/30 rounded p-3 inline-flex items-start gap-2 w-full">
                <AlertCircle size={14} className="text-danger shrink-0 mt-0.5" />
                <p className="text-[13px] text-danger">{error || localError}</p>
              </div>
            )}

            <div className="flex gap-2">
              <button
                onClick={handleSubmit}
                disabled={submitting || !!localError || !cfg.paper_name.trim()}
                className="flex-1 h-11 rounded-lg bg-teacher text-white text-[14px] font-medium hover:opacity-90 disabled:bg-n-300 inline-flex items-center justify-center gap-1.5"
              >
                {submitting ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                {submitting ? '生成中…' : '生成并保存答题卡'}
              </button>
            </div>
          </div>

          {/* 右侧：实时预览（缩小） */}
          <SheetPreview cfg={cfg} previewQr={previewQr} />
        </div>
      </div>
    </main>
  )
}
