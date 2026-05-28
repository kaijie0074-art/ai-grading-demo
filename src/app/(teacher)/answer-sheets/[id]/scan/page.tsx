'use client'

import { useMemo, useRef, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useApi } from '@/hooks/useApi'
import { useFileDrop } from '@/hooks/useFileDrop'
import { useConfirm, useToast } from '@/components/ui'
import { apiSend, errorMessage } from '@/lib/api-client'
import {
  ArrowLeft, Upload, Loader2, AlertCircle, CheckCircle, XCircle, Camera,
  RotateCcw, ChevronDown, ChevronUp, RefreshCcw, Plus, Files, Pencil, Save,
} from 'lucide-react'

interface PerQuestion {
  no: number
  type: string
  student: string
  correct: string
  is_correct: boolean | null
}

interface ScanResult {
  id: number
  photo_path: string
  qr_decoded: string | null
  student: { id: number; name: string } | null
  answers: Record<string, string>
  low_confidence: number[]
  score: number
  gradable: number
  total: number
  per_question: PerQuestion[]
  corrected?: boolean
}

interface SheetMeta {
  paper_name: string
  template_id: string
}

interface BatchItem {
  id: string
  file: File
  fileName: string
  preview: string        // object URL（PDF 是 blob，处理后会被服务器返回的 photo_path 覆盖）
  isPdf: boolean
  status: 'queued' | 'running' | 'done' | 'failed'
  result?: ScanResult
  error?: string
}

let _idSeq = 0
const newId = () => `b${Date.now()}_${++_idSeq}`

export default function ScanAnswerSheetPage() {
  const params = useParams<{ id: string }>()
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement>(null)
  const addRef = useRef<HTMLInputElement>(null)
  // item 7: 移动端直接调摄像头拍照的隐藏 input
  const cameraRef = useRef<HTMLInputElement>(null)
  const { data: sheet } = useApi<SheetMeta>(`/api/answer-sheets/${params.id}`)
  const meta: SheetMeta | null = sheet
    ? { paper_name: sheet.paper_name, template_id: sheet.template_id }
    : null
  const [items, setItems] = useState<BatchItem[]>([])
  const [running, setRunning] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const runningRef = useRef(false)
  // 用 ref 持有队列：React 18 函数式 setState 回调不一定立即执行，靠 ref 才能可靠串行
  const queueRef = useRef<BatchItem[]>([])

  // 处理单个文件：上传 → 识别 → 更新状态
  const processItem = async (item: BatchItem) => {
    setItems(prev => prev.map(x => x.id === item.id ? { ...x, status: 'running', error: undefined } : x))
    try {
      const fd = new FormData()
      fd.append('file', item.file)
      const res = await fetch(`/api/answer-sheets/${params.id}/scan`, { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '识别失败')
      const result = data as ScanResult
      setItems(prev => prev.map(x => x.id === item.id ? {
        ...x,
        status: 'done',
        result,
        preview: result.photo_path || x.preview,
        isPdf: false,  // 服务端总是返回 PNG
      } : x))
    } catch (err) {
      setItems(prev => prev.map(x => x.id === item.id ? {
        ...x,
        status: 'failed',
        error: err instanceof Error ? err.message : '识别失败',
      } : x))
    }
  }

  // 把新加 / 重试的 items 入队并启动串行处理（如果已在跑就只入队）
  const enqueueAndStart = async (toQueue: BatchItem[]) => {
    queueRef.current.push(...toQueue)
    if (runningRef.current) return
    runningRef.current = true
    setRunning(true)
    try {
      while (queueRef.current.length > 0) {
        const next = queueRef.current.shift()!
        await processItem(next)
      }
    } finally {
      runningRef.current = false
      setRunning(false)
    }
  }

  const addFiles = (files: FileList | File[]) => {
    const arr = Array.from(files)
    if (arr.length === 0) return
    const newItems: BatchItem[] = arr.map(f => ({
      id: newId(),
      file: f,
      fileName: f.name,
      preview: URL.createObjectURL(f),
      isPdf: f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'),
      status: 'queued',
    }))
    setItems(prev => [...prev, ...newItems])
    enqueueAndStart(newItems)
  }

  // 支持把答题卡照片 / PDF 从微信 / 桌面直接拖进来
  const { dragging, dropHandlers } = useFileDrop(addFiles)

  const retryItem = (id: string) => {
    setItems(prev => {
      const found = prev.find(x => x.id === id)
      if (!found) return prev
      // 重置后入队
      enqueueAndStart([{ ...found, status: 'queued', error: undefined, result: undefined }])
      return prev.map(x => x.id === id ? { ...x, status: 'queued', error: undefined } : x)
    })
  }

  const removeItem = (id: string) => {
    setItems(prev => prev.filter(x => x.id !== id))
    if (expandedId === id) setExpandedId(null)
  }

  // item 6: 人工订正保存后，用重新判分的结果更新该行
  const applyCorrection = (itemId: string, patch: Partial<ScanResult>) => {
    setItems(prev =>
      prev.map(x => (x.id === itemId && x.result ? { ...x, result: { ...x.result, ...patch } } : x)),
    )
  }

  const resetAll = async () => {
    if (running && !(await confirm({ message: '正在批改中，确定清空全部？', danger: true }))) return
    queueRef.current = []
    setItems([])
    setExpandedId(null)
    if (fileRef.current) fileRef.current.value = ''
    if (addRef.current) addRef.current.value = ''
  }

  const retryFailed = () => {
    const failedItems = items.filter(x => x.status === 'failed')
    if (failedItems.length === 0) return
    setItems(prev => prev.map(x => x.status === 'failed' ? { ...x, status: 'queued', error: undefined } : x))
    enqueueAndStart(failedItems.map(f => ({ ...f, status: 'queued', error: undefined, result: undefined })))
  }

  const stats = useMemo(() => {
    let queued = 0, run = 0, done = 0, failed = 0
    for (const x of items) {
      if (x.status === 'queued') queued++
      else if (x.status === 'running') run++
      else if (x.status === 'done') done++
      else if (x.status === 'failed') failed++
    }
    return { total: items.length, queued, run, done, failed }
  }, [items])

  const expandedItem = items.find(x => x.id === expandedId)

  return (
    <main className="min-h-screen bg-n-50 py-6">
      {/* 整页可拖放：从微信 / 桌面把答题卡一张张拖进来都会自动累加 */}
      <div {...dropHandlers} className="relative max-w-6xl mx-auto px-4">
        {dragging && (
          <div className="absolute inset-0 z-30 m-2 rounded-xl bg-teacher-soft/95 border-2 border-dashed border-teacher flex items-center justify-center pointer-events-none">
            <div className="text-center">
              <div className="text-[16px] font-semibold text-teacher-fg">松开即可添加答题卡</div>
              <div className="text-[12.5px] text-n-500 mt-1">支持一次多张；也可一张张拖入，会自动累加</div>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between mb-5">
          <div>
            <Link href={`/answer-sheets/${params.id}`} className="inline-flex items-center gap-1 text-[13px] text-n-500 hover:text-n-700 mb-1">
              <ArrowLeft size={14} /> 返回答题卡
            </Link>
            <h1 className="text-xl font-bold text-n-900 inline-flex items-center gap-2">
              <Camera size={20} className="text-teacher" /> 扫描批改
            </h1>
            <p className="text-[12px] text-n-500 mt-0.5">
              {meta?.paper_name || '...'}（{meta?.template_id || ''}）
            </p>
          </div>
          {items.length > 0 && (
            <div className="flex gap-2">
              {stats.failed > 0 && !running && (
                <button
                  onClick={retryFailed}
                  className="inline-flex items-center gap-1 h-9 px-3 rounded border border-warning/40 text-[13px] text-warning hover:bg-warning-soft"
                >
                  <RefreshCcw size={13} /> 重试失败（{stats.failed}）
                </button>
              )}
              <button
                onClick={() => cameraRef.current?.click()}
                disabled={running}
                className="inline-flex items-center gap-1 h-9 px-3 rounded border border-n-200 text-[13px] text-n-700 hover:bg-n-50 disabled:opacity-50 sm:hidden"
              >
                <Camera size={13} /> 拍照
              </button>
              <button
                onClick={() => addRef.current?.click()}
                disabled={running}
                className="inline-flex items-center gap-1 h-9 px-3 rounded border border-n-200 text-[13px] text-n-700 hover:bg-n-50 disabled:opacity-50"
              >
                <Plus size={13} /> 继续添加
              </button>
              <button
                onClick={resetAll}
                className="inline-flex items-center gap-1 h-9 px-3 rounded border border-n-200 text-[13px] text-n-500 hover:text-danger hover:border-danger/40"
              >
                <RotateCcw size={13} /> 清空
              </button>
              <input
                ref={addRef}
                type="file"
                multiple
                accept="image/*,application/pdf,.pdf"
                className="hidden"
                onChange={e => {
                  if (e.target.files) addFiles(e.target.files)
                  e.target.value = ''
                }}
              />
            </div>
          )}
        </div>

        {items.length === 0 && (
          <div className="bg-white border border-dashed border-n-300 rounded-lg p-10 text-center">
            <Camera size={36} className="mx-auto text-n-300 mb-3" />
            <p className="text-sm text-n-600 mb-1">上传一份或多份学生答题卡（照片 / PDF），AI 自动识别并批改</p>
            <p className="text-[12px] text-n-400 mb-4">可一次多选，也可从微信 / 桌面把图片一张张拖进来累加。手机可直接拍照。</p>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <button
                onClick={() => cameraRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-teacher text-white rounded-lg hover:opacity-90 text-sm font-medium sm:hidden"
              >
                <Camera size={14} /> 拍照上传
              </button>
              <button
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-n-300 text-n-700 hover:bg-n-50 sm:bg-teacher sm:text-white sm:border-transparent sm:hover:bg-teacher sm:hover:opacity-90"
              >
                <Files size={14} /> 选择文件（可多选）
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              multiple
              accept="image/*,application/pdf,.pdf"
              className="hidden"
              onChange={e => {
                if (e.target.files) addFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </div>
        )}

        {/* item 7: 移动端调摄像头拍照（capture=environment 直接打开后置摄像头） */}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={e => {
            if (e.target.files) addFiles(e.target.files)
            e.target.value = ''
          }}
        />

        {items.length > 0 && (
          <>
            {/* 进度总览 */}
            <div className="bg-white border border-n-200 rounded-lg p-3 mb-3">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[12.5px] text-n-700 font-medium">
                  {running ? <Loader2 size={13} className="inline animate-spin mr-1 text-teacher" /> : null}
                  批改进度 {stats.done + stats.failed} / {stats.total}
                </span>
                <span className="text-[11.5px] text-n-500">
                  <span className="text-success">完成 {stats.done}</span>
                  {stats.failed > 0 ? <span className="text-danger ml-2">失败 {stats.failed}</span> : null}
                  {stats.queued > 0 ? <span className="text-n-500 ml-2">待批改 {stats.queued}</span> : null}
                </span>
              </div>
              <div className="h-1.5 bg-n-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teacher transition-all"
                  style={{ width: `${stats.total > 0 ? ((stats.done + stats.failed) / stats.total) * 100 : 0}%` }}
                />
              </div>
            </div>

            {/* 批改列表 */}
            <div className="space-y-2 mb-4">
              {items.map(item => (
                <BatchRow
                  key={item.id}
                  item={item}
                  expanded={expandedId === item.id}
                  onExpandToggle={() => setExpandedId(expandedId === item.id ? null : item.id)}
                  onRetry={() => retryItem(item.id)}
                  onRemove={() => removeItem(item.id)}
                />
              ))}
            </div>

            {/* 选中行的详细结果 */}
            {expandedItem && expandedItem.status === 'done' && expandedItem.result && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5 pt-5 border-t border-n-200">
                <div className="bg-white border border-n-200 rounded-lg p-3">
                  <div className="text-[12px] text-n-500 mb-2 inline-flex items-center justify-between w-full">
                    <span>{expandedItem.fileName}</span>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={expandedItem.preview} alt="answer sheet" className="w-full rounded border border-n-100" />
                </div>
                <div className="space-y-4">
                  <ScoreCard result={expandedItem.result} />
                  <ResultTable
                    result={expandedItem.result}
                    sheetId={params.id}
                    onCorrected={patch => applyCorrection(expandedItem.id, patch)}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}

function StatusBadge({ status }: { status: BatchItem['status'] }) {
  const cfg = {
    queued: { label: '排队中', cls: 'bg-n-100 text-n-500' },
    running: { label: '识别中', cls: 'bg-info-soft text-info' },
    done: { label: '已批改', cls: 'bg-success-soft text-success' },
    failed: { label: '失败', cls: 'bg-danger-soft text-danger' },
  }[status]
  return (
    <span className={`inline-flex items-center gap-1 px-2 h-5 rounded-full text-[11px] ${cfg.cls}`}>
      {status === 'running' ? <Loader2 size={10} className="animate-spin" /> : null}
      {cfg.label}
    </span>
  )
}

function BatchRow({
  item, expanded, onExpandToggle, onRetry, onRemove,
}: {
  item: BatchItem
  expanded: boolean
  onExpandToggle: () => void
  onRetry: () => void
  onRemove: () => void
}) {
  const { result, status } = item
  const score = result ? (result.gradable > 0 ? `${result.score}/${result.gradable}` : '—') : ''
  const scoreCls = result && result.gradable > 0
    ? (result.score === result.gradable ? 'text-success' : result.score >= result.gradable * 0.6 ? 'text-warning' : 'text-danger')
    : 'text-n-400'
  return (
    <div className={`bg-white border rounded-lg p-2.5 flex items-center gap-3 ${expanded ? 'border-teacher/40 shadow-sm' : 'border-n-200'}`}>
      {/* 缩略图 */}
      <div className="shrink-0 w-12 h-14 bg-n-50 border border-n-200 rounded overflow-hidden flex items-center justify-center">
        {item.isPdf && status !== 'done' ? (
          <span className="text-[10px] text-n-400 font-mono">PDF</span>
        ) : (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={item.preview} alt="" className="w-full h-full object-cover" />
        )}
      </div>
      {/* 信息列 */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-[13px] text-n-800 font-medium truncate">{item.fileName}</span>
          <StatusBadge status={status} />
        </div>
        <div className="text-[11.5px] text-n-500 mt-0.5 flex items-center gap-2">
          {result?.student ? (
            <span><span className="text-n-700 font-medium">{result.student.name}</span> <span className="text-n-400">(QR 识别)</span></span>
          ) : result ? (
            <span className="text-n-400">未识别学生</span>
          ) : item.error ? (
            <span className="text-danger truncate max-w-md" title={item.error}>{item.error}</span>
          ) : status === 'running' ? (
            <span>AI 正在识别…</span>
          ) : <span className="text-n-400">等待批改</span>}
        </div>
      </div>
      {/* 得分 */}
      <div className="shrink-0 text-right">
        {result ? (
          <>
            <div className={`text-[18px] font-mono font-semibold tabular ${scoreCls}`}>{score}</div>
            <div className="text-[10.5px] text-n-400">得分</div>
          </>
        ) : null}
      </div>
      {/* 操作 */}
      <div className="shrink-0 flex items-center gap-1">
        {status === 'failed' && (
          <button
            onClick={onRetry}
            className="inline-flex items-center gap-1 h-7 px-2 rounded text-[11.5px] text-warning hover:bg-warning-soft"
          >
            <RefreshCcw size={11} /> 重试
          </button>
        )}
        {status === 'done' && (
          <button
            onClick={onExpandToggle}
            className="inline-flex items-center gap-1 h-7 px-2 rounded text-[11.5px] text-n-600 hover:bg-n-100"
          >
            {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            {expanded ? '收起' : '查看'}
          </button>
        )}
        <button
          onClick={onRemove}
          className="inline-flex items-center justify-center w-7 h-7 rounded text-n-400 hover:bg-danger-soft hover:text-danger"
          aria-label="移除"
        >
          <XCircle size={13} />
        </button>
      </div>
    </div>
  )
}

function ScoreCard({ result }: { result: ScanResult }) {
  const correctCount = result.per_question.filter(p => p.is_correct === true).length
  const wrongCount = result.per_question.filter(p => p.is_correct === false).length
  const ungraded = result.per_question.filter(p => p.is_correct === null).length
  return (
    <div className="bg-white border border-n-200 rounded-lg p-4">
      {result.student ? (
        <p className="text-[13px] text-n-600 mb-2">
          学生：<span className="font-medium text-n-900">{result.student.name}</span>
          <span className="text-[11px] text-n-500 ml-1">（从二维码识别）</span>
        </p>
      ) : (
        <p className="text-[12.5px] text-n-500 mb-2">未识别到学生信息 / 二维码</p>
      )}
      {result.gradable > 0 ? (
        <div className="flex items-end gap-3">
          <div>
            <div className="text-[10px] text-n-500 mb-0.5">得分</div>
            <div className="text-[28px] font-bold text-success leading-none">
              {result.score}<span className="text-[16px] text-n-400"> / {result.gradable}</span>
            </div>
          </div>
          <div className="flex-1 text-right text-[11.5px] text-n-500 space-y-0.5">
            <div><CheckCircle size={11} className="inline text-success mr-1" /> 正确 {correctCount}</div>
            <div><XCircle size={11} className="inline text-danger mr-1" /> 错误 {wrongCount}</div>
            {ungraded > 0 ? <div className="text-n-400">未录入答案 {ungraded}</div> : null}
            {result.low_confidence.length > 0 ? (
              <div className="text-warning">置信度低：第 {result.low_confidence.join(', ')} 题</div>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-[12.5px] text-warning">
          ⚠️ 该答题卡没录入标准答案，AI 只识别了学生作答，无法自动判分。
        </p>
      )}
    </div>
  )
}

const TYPE_SHORT: Record<string, string> = {
  single_choice: '单选',
  multi_choice: '多选',
  judge: '判断',
  fill_blank: '填空',
}

// item 6: 逐题识别表——支持人工订正 AI 低置信度 / 识别错误的学生答案
function ResultTable({
  result,
  sheetId,
  onCorrected,
}: {
  result: ScanResult
  sheetId: string
  onCorrected: (patch: Partial<ScanResult>) => void
}) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)

  const lowSet = useMemo(() => new Set(result.low_confidence), [result.low_confidence])

  const startEdit = () => {
    // 用当前逐题答案初始化草稿
    const init: Record<string, string> = {}
    for (const p of result.per_question) init[String(p.no)] = p.student
    setDraft(init)
    setEditing(true)
  }
  const cancelEdit = () => {
    setEditing(false)
    setDraft({})
  }

  // 与已识别答案相比，被改动的题数
  const changedCount = result.per_question.reduce(
    (n, p) => (editing && (draft[String(p.no)] ?? '') !== p.student ? n + 1 : n),
    0,
  )

  const saveCorrection = async () => {
    setSaving(true)
    try {
      const res = await apiSend<{
        answers: Record<string, string>
        per_question: PerQuestion[]
        score: number
        gradable: number
        total: number
      }>(`/api/answer-sheets/${sheetId}/scan/${result.id}`, 'PATCH', { answers: draft })
      onCorrected({
        answers: res.answers,
        per_question: res.per_question,
        score: res.score,
        gradable: res.gradable,
        corrected: true,
      })
      setEditing(false)
      setDraft({})
      toast('订正已保存，已重新判分', 'success')
    } catch (err) {
      toast(errorMessage(err, '订正失败'), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="bg-white border border-n-200 rounded-lg overflow-hidden">
      <div className="px-4 py-2 border-b border-n-100 flex items-center justify-between">
        <h3 className="text-[13px] font-bold text-n-800">
          逐题识别
          {result.corrected ? (
            <span className="ml-1.5 text-[10.5px] font-normal text-success">· 已人工订正</span>
          ) : null}
        </h3>
        {editing ? (
          <div className="flex items-center gap-1.5">
            <button
              onClick={cancelEdit}
              disabled={saving}
              className="inline-flex items-center h-7 px-2.5 rounded text-[11.5px] text-n-500 hover:bg-n-100 disabled:opacity-50"
            >
              取消
            </button>
            <button
              onClick={saveCorrection}
              disabled={saving || changedCount === 0}
              className="inline-flex items-center gap-1 h-7 px-2.5 rounded bg-teacher text-white text-[11.5px] hover:opacity-90 disabled:opacity-50"
            >
              {saving ? <Loader2 size={11} className="animate-spin" /> : <Save size={11} />}
              保存订正{changedCount > 0 ? `（${changedCount}）` : ''}
            </button>
          </div>
        ) : (
          <button
            onClick={startEdit}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-n-200 text-[11.5px] text-n-600 hover:border-teacher hover:text-teacher-fg"
          >
            <Pencil size={11} /> 订正答案
          </button>
        )}
      </div>

      {/* 低置信度提示 */}
      {result.low_confidence.length > 0 && !editing ? (
        <div className="px-4 py-2 bg-warning-soft/60 border-b border-warning/20 text-[11.5px] text-warning flex items-center gap-1.5">
          <AlertCircle size={12} className="shrink-0" />
          AI 对第 {result.low_confidence.join('、')} 题识别不确定，建议核对左侧原图后点「订正答案」。
        </div>
      ) : null}

      <div className="max-h-[60vh] overflow-y-auto">
        <table className="w-full text-[12.5px]">
          <thead className="bg-n-50 sticky top-0">
            <tr className="text-n-500">
              <th className="px-3 py-2 text-left font-medium w-12">#</th>
              <th className="px-2 py-2 text-left font-medium w-14">题型</th>
              <th className="px-2 py-2 text-left font-medium">学生答案</th>
              <th className="px-2 py-2 text-left font-medium">正确答案</th>
              <th className="px-2 py-2 text-center font-medium w-10">✓</th>
            </tr>
          </thead>
          <tbody>
            {result.per_question.map(p => {
              const isLow = lowSet.has(p.no)
              return (
                <tr
                  key={p.no}
                  className={`border-t border-n-100 ${
                    editing && isLow ? 'bg-warning-soft/40' : p.is_correct === false ? 'bg-danger-soft/30' : ''
                  }`}
                >
                  <td className="px-3 py-1.5 font-mono text-n-600">{String(p.no).padStart(2, '0')}</td>
                  <td className="px-2 py-1.5 text-n-500 text-[11.5px]">{TYPE_SHORT[p.type] || p.type}</td>
                  <td className="px-2 py-1.5 text-n-900">
                    {editing ? (
                      <input
                        value={draft[String(p.no)] ?? ''}
                        onChange={e => setDraft(d => ({ ...d, [String(p.no)]: e.target.value }))}
                        className={`w-full px-1.5 py-0.5 border rounded text-[12.5px] outline-none focus:border-teacher uppercase ${
                          isLow ? 'border-warning/50 bg-white' : 'border-n-200'
                        }`}
                        placeholder="—"
                      />
                    ) : (
                      <>
                        {p.student || <span className="text-n-300">（未作答）</span>}
                        {isLow ? (
                          <span className="ml-1 inline-block px-1 py-0 rounded bg-warning-soft text-warning text-[10px]">
                            不确定
                          </span>
                        ) : null}
                      </>
                    )}
                  </td>
                  <td className="px-2 py-1.5 text-n-500">
                    {p.correct || <span className="text-n-300">（未录入）</span>}
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    {p.is_correct === true ? <CheckCircle size={14} className="inline text-success" />
                      : p.is_correct === false ? <XCircle size={14} className="inline text-danger" />
                      : <span className="text-n-300">—</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
