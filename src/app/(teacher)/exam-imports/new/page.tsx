'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { useApi } from '@/hooks/useApi'
import { useFileDrop } from '@/hooks/useFileDrop'
import { errorMessage } from '@/lib/api-client'

interface ClassItem {
  id: number
  name: string
  subject: string
  grade: string
}

export default function NewExamImportPage() {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const { data: classes = [] } = useApi<ClassItem[]>('/api/classes')
  const [file, setFile] = useState<File | null>(null)
  const [subject, setSubject] = useState('')
  const [grade, setGrade] = useState('')
  const [classId, setClassId] = useState('')
  const [note, setNote] = useState('')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  function selectFile(f: File) {
    const name = f.name.toLowerCase()
    const ok =
      name.endsWith('.pdf') ||
      name.endsWith('.docx') ||
      /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/.test(name) ||
      (f.type || '').startsWith('image/')
    if (!ok) {
      setError('仅支持 PDF / Word / 图片')
      setFile(null)
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setFile(f)
    setError('')
  }
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) selectFile(f)
  }
  // 支持从微信 / 桌面直接拖文件进来
  const { dragging, dropHandlers } = useFileDrop(files => {
    if (files[0]) selectFile(files[0])
  }, uploading)

  // P2-C：把班级的 grade（可能是"初一"等别称）归一化成 select 选项
  const normalizeGrade = (g: string): string => {
    const map: Record<string, string> = {
      '初一': '七年级', '初二': '八年级', '初三': '九年级',
      '1年级': '一年级', '2年级': '二年级', '3年级': '三年级',
      '4年级': '四年级', '5年级': '五年级', '6年级': '六年级',
      '7年级': '七年级', '8年级': '八年级', '9年级': '九年级',
    }
    return map[g] || g
  }

  function handleClassChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const val = e.target.value
    setClassId(val)
    if (val) {
      const cls = classes.find(c => c.id === parseInt(val))
      if (cls) {
        if (cls.subject && !subject) setSubject(cls.subject)
        if (cls.grade && !grade) setGrade(normalizeGrade(cls.grade))
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!file) { setError('请选择文件'); return }
    if (!subject.trim()) { setError('请填写科目'); return }

    setUploading(true)
    setError('')

    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('subject', subject.trim())
      formData.append('grade', grade.trim())
      if (classId) {
        formData.append('class_id', classId)
        const cls = classes.find(c => c.id === parseInt(classId))
        if (cls) formData.append('class_name', cls.name)
      }
      if (note.trim()) formData.append('note', note.trim())

      const res = await fetch('/api/exam-imports', {
        method: 'POST',
        body: formData,
      })

      const data = await res.json()
      if (!res.ok) {
        setError(data.error || '上传失败')
        return
      }

      router.push(`/exam-imports/${data.id}`)
    } catch (err) {
      setError(errorMessage(err, '上传失败，请重试'))
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-6">
        <a href="/exam-imports" className="text-n-500 hover:text-n-700">
          &larr; 返回列表
        </a>
        <h1 className="text-2xl font-bold">新建试卷导入</h1>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border rounded-xl p-6 space-y-5">
        {/* 文件上传 */}
        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">
            试卷文件 <span className="text-danger">*</span>
          </label>
          <div
            {...dropHandlers}
            className={`rounded-lg border-2 border-dashed p-3 transition-colors ${
              dragging ? 'border-info bg-info-soft' : 'border-n-200'
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,image/*"
              onChange={handleFileChange}
              className="block w-full text-sm text-n-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-info-soft file:text-info hover:file:bg-info-soft"
            />
            <p className="text-xs text-n-400 mt-1.5">
              {dragging ? '松开即可上传' : '支持 PDF / Word / 图片，也可从微信 / 桌面直接把文件拖到这里'}
            </p>
          </div>
          {file && (
            <p className="text-xs text-n-500 mt-1">
              已选择: {file.name} ({(file.size / 1024).toFixed(1)} KB)
            </p>
          )}
        </div>

        {/* 科目（P2-C：常用学科下拉建议，仍允许自定义文本） */}
        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">
            科目 <span className="text-danger">*</span>
          </label>
          <input
            type="text"
            list="subject-options"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="如：数学、英语（可选下拉或自由输入）"
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
          <datalist id="subject-options">
            <option value="数学" />
            <option value="语文" />
            <option value="英语" />
            <option value="物理" />
            <option value="化学" />
            <option value="生物" />
            <option value="政治" />
            <option value="历史" />
            <option value="地理" />
          </datalist>
        </div>

        {/* 年级（P2-C：强约束下拉，避免 一年级/1年级/初一 混写） */}
        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">年级</label>
          <select
            value={grade}
            onChange={e => setGrade(e.target.value)}
            className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
          >
            <option value="">不指定</option>
            <optgroup label="小学">
              <option value="一年级">一年级</option>
              <option value="二年级">二年级</option>
              <option value="三年级">三年级</option>
              <option value="四年级">四年级</option>
              <option value="五年级">五年级</option>
              <option value="六年级">六年级</option>
            </optgroup>
            <optgroup label="初中">
              <option value="七年级">七年级（初一）</option>
              <option value="八年级">八年级（初二）</option>
              <option value="九年级">九年级（初三）</option>
            </optgroup>
            <optgroup label="高中">
              <option value="高一">高一</option>
              <option value="高二">高二</option>
              <option value="高三">高三</option>
            </optgroup>
          </select>
        </div>

        {/* 班级 */}
        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">关联班级</label>
          <select
            value={classId}
            onChange={handleClassChange}
            className="w-full border rounded-lg px-3 py-2 text-sm"
          >
            <option value="">不关联班级</option>
            {classes.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}{c.subject ? ` (${c.subject})` : ''}{c.grade ? ` - ${c.grade}` : ''}
              </option>
            ))}
          </select>
        </div>

        {/* 备注 */}
        <div>
          <label className="block text-sm font-medium text-n-700 mb-1">备注</label>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder="可选，给 AI 的额外提示，如：这份试卷主要考查函数和几何"
            rows={3}
            className="w-full border rounded-lg px-3 py-2 text-sm"
          />
        </div>

        {error && (
          <div className="bg-danger-soft text-danger px-4 py-2 rounded-lg text-sm">{error}</div>
        )}

        <button
          type="submit"
          disabled={uploading}
          className="w-full py-2.5 bg-teacher text-white rounded-lg hover:bg-teacher-fg disabled:opacity-50 disabled:cursor-not-allowed transition-colors font-medium"
        >
          {uploading ? '上传中...' : '上传并解析'}
        </button>
      </form>
    </div>
  )
}
