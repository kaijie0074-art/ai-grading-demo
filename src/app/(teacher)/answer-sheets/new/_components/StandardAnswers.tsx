'use client'

/**
 * 标准答案区：手动逐题录入（StandardAnswersInput）+ 从答案文档 AI 提取（AnswerImportButton）。
 * 两者均通过 cfg / setCfg props 操作配置，自包含。
 */

import { useRef, useState } from 'react'
import { Loader2, Upload, FileText, Check, AlertCircle } from 'lucide-react'
import { expandQuestions, type AnswerSheetConfig } from '@/lib/answer-sheet'
import { useFileDrop } from '@/hooks/useFileDrop'
import { buildMultiChoiceCombos } from './shared'

export function StandardAnswersInput({ cfg, setCfg }: { cfg: AnswerSheetConfig; setCfg: React.Dispatch<React.SetStateAction<AnswerSheetConfig>> }) {
  const expanded = expandQuestions(cfg)
  const answers = cfg.correct_answers || {}
  const kpoints = cfg.knowledge_points || {}
  const setAnswer = (no: number, val: string) => {
    setCfg(prev => {
      const next = { ...(prev.correct_answers || {}) }
      if (val === '') delete next[no]
      else next[no] = val
      return { ...prev, correct_answers: next }
    })
  }
  const setKp = (no: number, val: string) => {
    setCfg(prev => {
      const next = { ...(prev.knowledge_points || {}) }
      if (!val.trim()) delete next[no]
      else next[no] = val.trim()
      return { ...prev, knowledge_points: next }
    })
  }
  if (expanded.length === 0) {
    return <p className="text-[12px] text-n-400">先配置题型才能输入答案</p>
  }
  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1.4fr)] gap-2 text-[10.5px] text-n-400 px-1">
        <span>#</span>
        <span>正确答案</span>
        <span>知识点（统计用，可空）</span>
      </div>
      {expanded.map(q => (
        <div key={q.no} className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1.4fr)] gap-2 items-center">
          <span className="font-mono text-[12px] text-n-500">{String(q.no).padStart(2, '0')}</span>
          {q.type === 'single_choice' || q.type === 'multi_choice' ? (
            <select
              value={answers[q.no] || ''}
              onChange={e => setAnswer(q.no, e.target.value)}
              className="w-full h-8 px-2 rounded border border-n-200 text-[12.5px] focus:border-teacher outline-none"
            >
              <option value="">未填</option>
              {q.type === 'single_choice' ? (
                q.options.map(o => <option key={o} value={o}>{o}</option>)
              ) : (
                buildMultiChoiceCombos(q.options).map(c => <option key={c} value={c}>{c}</option>)
              )}
            </select>
          ) : q.type === 'judge' ? (
            <select
              value={answers[q.no] || ''}
              onChange={e => setAnswer(q.no, e.target.value)}
              className="w-full h-8 px-2 rounded border border-n-200 text-[12.5px] focus:border-teacher outline-none"
            >
              <option value="">未填</option>
              <option value="对">对</option>
              <option value="错">错</option>
            </select>
          ) : (
            <input
              type="text"
              value={answers[q.no] || ''}
              onChange={e => setAnswer(q.no, e.target.value)}
              placeholder="填空答案"
              className="w-full h-8 px-2 rounded border border-n-200 text-[12.5px] focus:border-teacher outline-none"
            />
          )}
          <input
            type="text"
            value={kpoints[q.no] || ''}
            onChange={e => setKp(q.no, e.target.value)}
            placeholder="如：矩形对角线"
            className="w-full h-8 px-2 rounded border border-n-200 text-[12.5px] focus:border-teacher outline-none"
          />
        </div>
      ))}
    </div>
  )
}

export function AnswerImportButton({ cfg, setCfg }: { cfg: AnswerSheetConfig; setCfg: React.Dispatch<React.SetStateAction<AnswerSheetConfig>> }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const handleFile = async (file: File) => {
    setBusy(true)
    setMsg('')
    setError('')
    try {
      const fd = new FormData()
      fd.append('file', file)
      // 把当前题目结构也传过去，让 AI 更精准
      fd.append('groups', JSON.stringify(cfg.questions))
      const res = await fetch('/api/answer-sheets/parse-answers', { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || '答案提取失败')
      const answers: Record<string, string> = data.answers || {}
      // 合并：保留用户手动填的；AI 新提取的覆盖空位
      setCfg(prev => {
        const cur = prev.correct_answers || {}
        const next: Record<number, string> = { ...cur }
        for (const [k, v] of Object.entries(answers)) {
          const n = parseInt(k)
          if (!Number.isInteger(n)) continue
          // 用户已填的不覆盖
          if (cur[n]) continue
          next[n] = v
        }
        return { ...prev, correct_answers: next }
      })
      setMsg(`提取到 ${Object.keys(answers).length} 道题答案，已填入${data.total > 0 ? `（覆盖率 ${data.matched}/${data.total}）` : ''}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : '答案提取失败')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return <AnswerImportCard busy={busy} msg={msg} error={error} inputRef={inputRef} onFile={handleFile} />
}

function AnswerImportCard({
  busy,
  msg,
  error,
  inputRef,
  onFile,
}: {
  busy: boolean
  msg: string
  error: string
  inputRef: React.RefObject<HTMLInputElement>
  onFile: (file: File) => void
}) {
  const { dragging, dropHandlers } = useFileDrop(files => {
    if (files[0]) onFile(files[0])
  }, busy)

  return (
    <div
      {...dropHandlers}
      className={`mb-3 rounded-lg p-3 border transition-colors ${
        dragging ? 'border-teacher border-2 bg-teacher-soft' : 'border-teacher/20 bg-teacher-soft/40'
      }`}
    >
      <div className="flex items-start gap-3">
        <FileText size={18} className="text-teacher shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <div className="text-[12.5px] font-medium text-n-800">从答案 / 解析文档自动提取</div>
          <div className="text-[11.5px] text-n-500 mt-0.5">
            {dragging ? '松开即可上传' : '上传答案版 Word / PDF / 图片（可从微信直接拖入），AI 自动填入每题标准答案'}
          </div>
          {msg ? <p className="text-[11.5px] text-success mt-1 inline-flex items-center gap-1"><Check size={11} /> {msg}</p> : null}
          {error ? <p className="text-[11.5px] text-danger mt-1 inline-flex items-center gap-1"><AlertCircle size={11} /> {error}</p> : null}
        </div>
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="shrink-0 inline-flex items-center gap-1 h-8 px-3 rounded bg-teacher text-white text-[12.5px] hover:opacity-90 disabled:bg-n-300"
        >
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
          {busy ? '提取中…' : '上传答案'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,.docx,image/*"
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
          }}
        />
      </div>
    </div>
  )
}
