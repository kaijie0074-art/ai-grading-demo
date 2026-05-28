'use client'

/**
 * "从文档导入"区块：上传 Word/PDF 试卷，AI 识别题号题型填入表单。
 * 展示型组件，文件解析逻辑（handleImportFile）与状态由父组件持有并通过 props 注入。
 */

import { Loader2, Upload, FileText, Check } from 'lucide-react'
import { useFileDrop } from '@/hooks/useFileDrop'

export function DocumentImport({
  importing,
  importMsg,
  fileInputRef,
  onImportFile,
}: {
  importing: boolean
  importMsg: string
  fileInputRef: React.RefObject<HTMLInputElement>
  onImportFile: (file: File) => void
}) {
  const { dragging, dropHandlers } = useFileDrop(files => {
    if (files[0]) onImportFile(files[0])
  }, importing)

  return (
    <div
      {...dropHandlers}
      className={`bg-gradient-to-br from-teacher-soft to-white border rounded-lg p-4 transition-colors ${
        dragging ? 'border-teacher border-2 bg-teacher-soft' : 'border-teacher/20'
      }`}
    >
      <div className="flex items-start gap-3">
        <FileText size={22} className="text-teacher shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <h3 className="text-[13.5px] font-bold text-n-900">从文档导入</h3>
          <p className="text-[12px] text-n-500 mt-0.5">
            {dragging ? '松开即可上传' : '上传 Word / PDF / 图片试卷（可从微信直接拖入），AI 自动识别题号与题型'}
          </p>
          {importMsg ? (
            <p className="text-[12px] text-success mt-2 inline-flex items-center gap-1">
              <Check size={13} /> {importMsg}
            </p>
          ) : null}
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={importing}
          className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded bg-teacher text-white text-[13px] font-medium hover:opacity-90 disabled:bg-n-300"
        >
          {importing ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
          {importing ? 'AI 解析中…' : '上传试卷'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,image/*"
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) onImportFile(f)
          }}
        />
      </div>
    </div>
  )
}
