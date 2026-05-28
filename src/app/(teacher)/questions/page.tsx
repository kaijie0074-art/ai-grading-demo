'use client'

import { useState, useRef } from 'react'
import { BookOpen, SearchX } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { useFileDrop } from '@/hooks/useFileDrop'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast, useConfirm, EmptyState } from '@/components/ui'

interface ParsedQuestion {
  subject: string
  grade: string
  knowledge_point: string
  question_text: string
  standard_answer: string
  grading_criteria: string
  difficulty: number
  common_errors: string[]
}

// P2-B: 题库列表
interface BankQuestion {
  id: number
  subject: string
  grade: string
  knowledge_point: string
  question_text: string
  standard_answer: string
  grading_criteria: string
  difficulty: number
  common_errors: string[]
  status: string
  created_at: string
}

interface ClassRow {
  id: number
  name: string
  subject?: string
  grade?: string
}

export default function QuestionsPage() {
  const toast = useToast()
  const confirm = useConfirm()
  const [docFile, setDocFile] = useState<File | null>(null)
  const [docImporting, setDocImporting] = useState(false)
  const [parsedQuestions, setParsedQuestions] = useState<ParsedQuestion[]>([])
  const [docError, setDocError] = useState('')
  const [confirmingImport, setConfirmingImport] = useState(false)
  const [importResult, setImportResult] = useState<{ success: number; failed: number; errors: string[] } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // P2-B: 题库列表区状态
  const [showUpload, setShowUpload] = useState(false)  // 默认收起上传区
  const [uploadClassId, setUploadClassId] = useState<string>('')  // 导入时绑定的班级；空 = 不绑定（题库通用）
  const { data: questions = [], loading: listLoading, refetch: fetchQuestions } = useApi<BankQuestion[]>('/api/questions')
  const { data: classList = [] } = useApi<ClassRow[]>('/api/classes')
  const [filterSubject, setFilterSubject] = useState('')
  const [filterGrade, setFilterGrade] = useState('')
  const [filterKnowledge, setFilterKnowledge] = useState('')
  const [filterKeyword, setFilterKeyword] = useState('')
  const [viewQuestion, setViewQuestion] = useState<BankQuestion | null>(null)

  const selectDocFile = (file: File) => {
    setDocFile(file)
    setParsedQuestions([])
    setDocError('')
    setImportResult(null)
  }
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) selectDocFile(file)
  }
  // 支持从微信 / 桌面直接把文档拖进上传框
  const docDrop = useFileDrop(files => {
    if (files[0]) selectDocFile(files[0])
  }, docImporting)

  const handleParse = async () => {
    if (!docFile) { setDocError('请选择文件'); return }
    setDocImporting(true)
    setDocError('')
    setParsedQuestions([])
    setImportResult(null)
    let received = 0
    try {
      const formData = new FormData()
      formData.append('file', docFile)
      const res = await fetch('/api/questions/import-document', { method: 'POST', body: formData })
      if (!res.ok || !res.body) {
        let msg = '解析失败'
        try { msg = (await res.json()).error || msg } catch { /* keep default */ }
        throw new Error(msg)
      }
      // 读取 SSE 流，边解析边追加题目预览
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buf = ''
      let streamError = ''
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
          const eventName = eMatch[1].trim()
          let data: { new?: ParsedQuestion[]; message?: string; total?: number; subject?: string; grade?: string } = {}
          try { data = JSON.parse(dMatch[1].trim()) } catch { continue }
          if (eventName === 'questions' && Array.isArray(data.new)) {
            received += data.new.length
            setParsedQuestions(prev => [...prev, ...(data.new as ParsedQuestion[])])
          } else if (eventName === 'error') {
            streamError = data.message || '解析失败'
          } else if (eventName === 'done') {
            // 用 done 里的 total 兜底（流早期被 React batch 吞掉的题不会丢，但用 total 双保险）
            received = data.total ?? received
          }
        }
      }
      if (streamError) throw new Error(streamError)
      if (received === 0) {
        setDocError('未能从文档中识别出题目，请检查文档内容')
      }
    } catch (err: unknown) {
      setDocError(errorMessage(err, '文档解析失败，请稍后重试'))
    } finally {
      setDocImporting(false)
    }
  }

  const handleConfirmImport = async () => {
    if (parsedQuestions.length === 0) return
    setConfirmingImport(true)
    setDocError('')
    try {
      const result = await apiSend<{ success: number; failed: number; errors: string[] }>(
        '/api/questions/import',
        'POST',
        { questions: parsedQuestions, class_id: uploadClassId ? parseInt(uploadClassId) : null },
      )
      setImportResult(result)
      setParsedQuestions([])
      setDocFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      // P2-B: 导入完成后刷新题库列表
      fetchQuestions()
    } catch (err: unknown) {
      setDocError(errorMessage(err, '导入失败，请稍后重试'))
    } finally {
      setConfirmingImport(false)
    }
  }

  const handleReset = () => {
    setDocFile(null)
    setParsedQuestions([])
    setDocError('')
    setImportResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleDelete = async (id: number) => {
    if (!(await confirm({ message: '确定删除这道题？', danger: true }))) return
    try {
      await apiSend(`/api/questions/${id}`, 'DELETE')
      fetchQuestions()
      if (viewQuestion?.id === id) setViewQuestion(null)
    } catch (err) {
      toast(errorMessage(err, '删除失败'), 'error')
    }
  }

  // P2-B: 前端过滤
  const subjects = Array.from(new Set(questions.map(q => q.subject).filter(Boolean)))
  const grades = Array.from(new Set(questions.map(q => q.grade).filter(Boolean)))

  const filtered = questions.filter(q => {
    if (filterSubject && q.subject !== filterSubject) return false
    if (filterGrade && q.grade !== filterGrade) return false
    if (filterKnowledge) {
      if (!(q.knowledge_point || '').toLowerCase().includes(filterKnowledge.toLowerCase())) return false
    }
    if (filterKeyword) {
      const kw = filterKeyword.toLowerCase()
      const hay = `${q.question_text} ${q.knowledge_point} ${q.standard_answer}`.toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })

  // KPI 按 grade 分组
  const gradeKpi = grades.map(g => ({ grade: g, count: questions.filter(q => q.grade === g).length }))

  return (
    <main className="min-h-screen bg-n-50 py-8">
      <div className="max-w-6xl mx-auto px-4">
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-2xl font-bold text-n-900">题库管理</h1>
            <p className="text-sm text-n-500 mt-1">浏览/筛选/删除已入库题目，或上传文档批量导入</p>
          </div>
          <button
            onClick={() => setShowUpload(s => !s)}
            className="px-4 py-2 bg-ai text-white rounded-lg hover:opacity-90 text-sm font-medium"
          >
            {showUpload ? '收起上传' : '+ 上传文档导入'}
          </button>
        </div>

        {/* KPI 行 */}
        <div className="mb-4 flex flex-wrap gap-3">
          <KpiBox label="全部" count={questions.length} highlight />
          {gradeKpi.map(g => (
            <KpiBox key={g.grade} label={g.grade} count={g.count} />
          ))}
        </div>

        {/* 上传区（默认收起） */}
        {showUpload && (
          <div className="bg-white rounded-lg border border-n-200 p-5 mb-5">
            <h2 className="text-base font-bold text-n-900 mb-3">上传文档</h2>

            {/* 绑定班级：选了班级后，导入的题就归这个班；不选 = 通用题库，所有班级都能用 */}
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <span className="text-sm text-n-700">归属班级</span>
              <select
                value={uploadClassId}
                onChange={e => setUploadClassId(e.target.value)}
                className="border rounded px-2 py-1.5 text-sm bg-white"
                disabled={docImporting || confirmingImport}
              >
                <option value="">通用题库（不绑定班级）</option>
                {classList.map(c => (
                  <option key={c.id} value={String(c.id)}>
                    {c.name}{c.subject ? ` · ${c.subject}` : ''}{c.grade ? ` · ${c.grade}` : ''}
                  </option>
                ))}
              </select>
              <span className="text-xs text-n-400">
                {uploadClassId ? '只这个班的作业能用到这批题' : '所有班级都能用到这批题'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <label
                {...docDrop.dropHandlers}
                className={`md:col-span-2 flex items-center gap-3 px-4 py-3 border-2 border-dashed rounded-lg transition-colors cursor-pointer ${
                  docDrop.dragging ? 'border-ai bg-ai-soft' : 'border-ai/40 hover:border-ai hover:bg-ai-soft'
                }`}
              >
                <svg className="w-6 h-6 text-ai/60 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                <span className="text-sm text-n-600 truncate">
                  {docDrop.dragging
                    ? '松开即可上传'
                    : docFile
                      ? docFile.name
                      : '点击选择，或把文件从微信 / 桌面拖到这里'}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.docx,image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              <div className="flex gap-2">
                {parsedQuestions.length === 0 && !docImporting && (
                  <button
                    onClick={handleParse}
                    disabled={!docFile}
                    className="flex-1 px-3 py-2 bg-ai text-white text-sm font-medium rounded-lg hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                  >
                    AI 解析
                  </button>
                )}
                {(docFile || parsedQuestions.length > 0) && (
                  <button
                    onClick={handleReset}
                    className="px-3 py-2 border border-n-300 text-n-700 text-sm rounded-lg hover:bg-n-50"
                  >
                    重选
                  </button>
                )}
              </div>
            </div>

            {docError && (
              <div className="bg-danger-soft border border-danger/30 rounded-md p-3 mt-3">
                <p className="text-danger text-sm">{docError}</p>
              </div>
            )}

            {docImporting && (
              <div className="flex items-center gap-3 py-3">
                <div className="w-5 h-5 border-4 border-ai/30 border-t-purple-600 rounded-full animate-spin shrink-0"></div>
                <p className="text-n-700 text-sm">
                  {parsedQuestions.length > 0
                    ? `AI 正在解析… 已识别 ${parsedQuestions.length} 道题`
                    : 'AI 正在解析文档，请稍候…'}
                </p>
              </div>
            )}

            {parsedQuestions.length > 0 && (
              <div className="mt-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-bold text-n-800">
                    {docImporting ? `已识别 ${parsedQuestions.length} 道题目（解析中…）` : `识别到 ${parsedQuestions.length} 道题目`}
                  </h3>
                </div>
                <div className="max-h-60 overflow-y-auto border border-n-200 rounded-md mb-3">
                  <table className="w-full text-xs">
                    <thead className="bg-n-50 sticky top-0">
                      <tr>
                        <th className="px-2 py-1.5 text-left font-medium text-n-600">#</th>
                        <th className="px-2 py-1.5 text-left font-medium text-n-600">科目</th>
                        <th className="px-2 py-1.5 text-left font-medium text-n-600">年级</th>
                        <th className="px-2 py-1.5 text-left font-medium text-n-600">知识点</th>
                        <th className="px-2 py-1.5 text-left font-medium text-n-600">题目摘要</th>
                        <th className="px-2 py-1.5 text-center font-medium text-n-600">难度</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedQuestions.map((q, i) => (
                        <tr key={i} className="border-t hover:bg-n-50">
                          <td className="px-2 py-1.5 text-n-400">{i + 1}</td>
                          <td className="px-2 py-1.5 text-n-800">{q.subject || '-'}</td>
                          <td className="px-2 py-1.5 text-n-800">{q.grade || '-'}</td>
                          <td className="px-2 py-1.5 text-n-800">{q.knowledge_point || '-'}</td>
                          <td className="px-2 py-1.5 text-n-800 max-w-xs truncate" title={q.question_text}>
                            {q.question_text.length > 40 ? q.question_text.slice(0, 40) + '...' : q.question_text}
                          </td>
                          <td className="px-2 py-1.5 text-center text-warning">
                            {'★'.repeat(q.difficulty)}{'☆'.repeat(5 - q.difficulty)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button
                  onClick={handleConfirmImport}
                  disabled={confirmingImport || docImporting}
                  className="w-full px-3 py-2 bg-success text-white text-sm font-medium rounded-lg hover:opacity-90 disabled:bg-n-300 disabled:cursor-not-allowed"
                >
                  {confirmingImport
                    ? '导入中...'
                    : docImporting
                      ? '等待 AI 解析完成…'
                      : `确认导入 ${parsedQuestions.length} 道题目${uploadClassId ? ` 到「${classList.find(c => String(c.id) === uploadClassId)?.name || ''}」` : '（通用题库）'}`}
                </button>
              </div>
            )}

            {importResult && (
              <div className={`rounded-md p-3 mt-3 ${importResult.failed > 0 ? 'bg-warning-soft border border-warning/30' : 'bg-success-soft border border-success/30'}`}>
                <p className="text-n-700 text-sm">
                  成功导入 <span className="font-bold text-success">{importResult.success}</span> 条
                  {importResult.failed > 0 && <>，失败 <span className="font-bold text-danger">{importResult.failed}</span> 条</>}
                </p>
                {importResult.errors.length > 0 && (
                  <ul className="mt-2 text-xs text-danger list-disc list-inside max-h-24 overflow-y-auto">
                    {importResult.errors.map((err, i) => <li key={i}>{err}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        {/* 筛选条 */}
        <div className="bg-white rounded-lg border border-n-200 p-3 mb-3 flex flex-wrap items-center gap-2">
          <select
            value={filterSubject}
            onChange={e => setFilterSubject(e.target.value)}
            className="border rounded px-2 py-1.5 text-sm"
          >
            <option value="">全部学科</option>
            {subjects.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          <select
            value={filterGrade}
            onChange={e => setFilterGrade(e.target.value)}
            className="border rounded px-2 py-1.5 text-sm"
          >
            <option value="">全部年级</option>
            {grades.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
          <input
            type="text"
            value={filterKnowledge}
            onChange={e => setFilterKnowledge(e.target.value)}
            placeholder="知识点"
            className="border rounded px-2 py-1.5 text-sm w-32"
          />
          <input
            type="text"
            value={filterKeyword}
            onChange={e => setFilterKeyword(e.target.value)}
            placeholder="搜索题干/答案"
            className="border rounded px-2 py-1.5 text-sm flex-1 min-w-[180px]"
          />
          {(filterSubject || filterGrade || filterKnowledge || filterKeyword) && (
            <button
              onClick={() => { setFilterSubject(''); setFilterGrade(''); setFilterKnowledge(''); setFilterKeyword('') }}
              className="text-sm text-n-500 hover:text-n-800"
            >
              清空
            </button>
          )}
          <span className="text-xs text-n-500 ml-auto tabular">{filtered.length} / {questions.length} 题</span>
        </div>

        {/* 题目列表表格 */}
        <div className="bg-white rounded-lg border border-n-200 overflow-hidden">
          {listLoading ? (
            <div className="py-8 text-center text-n-400 text-sm">加载中...</div>
          ) : filtered.length === 0 ? (
            questions.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="题库还是空的"
                description="上传 Word / PDF / 图片，AI 会自动拆解成一道道题目入库，供布置作业时选用。"
                action={{ label: '+ 上传文档导入', onClick: () => setShowUpload(true) }}
              />
            ) : (
              <EmptyState icon={SearchX} title="没有匹配的题目" description="换个筛选条件或清空搜索再试。" />
            )
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-n-50">
                <tr>
                  <th className="px-3 py-2 text-left font-medium text-n-600 w-12">#</th>
                  <th className="px-3 py-2 text-left font-medium text-n-600">题干预览</th>
                  <th className="px-3 py-2 text-left font-medium text-n-600 w-32">知识点</th>
                  <th className="px-3 py-2 text-left font-medium text-n-600 w-20">年级</th>
                  <th className="px-3 py-2 text-left font-medium text-n-600 w-20">学科</th>
                  <th className="px-3 py-2 text-center font-medium text-n-600 w-20">难度</th>
                  <th className="px-3 py-2 text-left font-medium text-n-600 w-32">创建时间</th>
                  <th className="px-3 py-2 text-center font-medium text-n-600 w-28">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-n-150">
                {filtered.slice(0, 500).map((q, i) => (
                  <tr key={q.id} className="hover:bg-n-50">
                    <td className="px-3 py-2 text-n-400 tabular">{i + 1}</td>
                    <td className="px-3 py-2 text-n-800 max-w-md truncate" title={q.question_text}>
                      {q.question_text.length > 60 ? q.question_text.slice(0, 60) + '...' : q.question_text}
                    </td>
                    <td className="px-3 py-2 text-n-700">{q.knowledge_point || '-'}</td>
                    <td className="px-3 py-2 text-n-700">{q.grade || '-'}</td>
                    <td className="px-3 py-2 text-n-700">{q.subject || '-'}</td>
                    <td className="px-3 py-2 text-center text-warning text-xs">
                      {'★'.repeat(q.difficulty)}{'☆'.repeat(5 - q.difficulty)}
                    </td>
                    <td className="px-3 py-2 text-xs text-n-500 tabular">{q.created_at?.slice(0, 10)}</td>
                    <td className="px-3 py-2 text-center space-x-2">
                      <button
                        onClick={() => setViewQuestion(q)}
                        className="text-teacher-fg hover:underline text-xs"
                      >
                        查看
                      </button>
                      <button
                        onClick={() => handleDelete(q.id)}
                        className="text-danger hover:underline text-xs"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {filtered.length > 500 && (
            <p className="px-3 py-2 text-xs text-n-400 text-center border-t">仅显示前 500 条，请用筛选缩小范围</p>
          )}
        </div>

        {/* 查看题目 modal */}
        {viewQuestion && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50" onClick={() => setViewQuestion(null)}>
            <div
              className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto"
              onClick={e => e.stopPropagation()}
            >
              <div className="px-6 py-4 border-b flex items-center justify-between">
                <h3 className="text-lg font-bold">题目详情 #{viewQuestion.id}</h3>
                <button onClick={() => setViewQuestion(null)} className="text-n-400 hover:text-n-700 text-xl">×</button>
              </div>
              <div className="px-6 py-4 space-y-4">
                <div className="flex flex-wrap gap-2 text-xs">
                  {viewQuestion.subject && <span className="px-2 py-0.5 bg-teacher-soft text-teacher rounded">{viewQuestion.subject}</span>}
                  {viewQuestion.grade && <span className="px-2 py-0.5 bg-info-soft text-info rounded">{viewQuestion.grade}</span>}
                  {viewQuestion.knowledge_point && <span className="px-2 py-0.5 bg-ai-soft text-ai-fg rounded">{viewQuestion.knowledge_point}</span>}
                  <span className="px-2 py-0.5 bg-warning-soft text-warning rounded">难度 {viewQuestion.difficulty}</span>
                </div>
                <div>
                  <div className="text-xs text-n-500 mb-1">题干</div>
                  <div className="bg-n-50 p-3 rounded text-sm text-n-800 whitespace-pre-wrap">{viewQuestion.question_text}</div>
                </div>
                <div>
                  <div className="text-xs text-n-500 mb-1">标准答案</div>
                  <div className="bg-success-soft p-3 rounded text-sm text-success-fg whitespace-pre-wrap">{viewQuestion.standard_answer}</div>
                </div>
                <div>
                  <div className="text-xs text-n-500 mb-1">评分标准</div>
                  <div className="bg-n-50 p-3 rounded text-sm text-n-700 whitespace-pre-wrap">{viewQuestion.grading_criteria || '-'}</div>
                </div>
                {viewQuestion.common_errors && viewQuestion.common_errors.length > 0 && (
                  <div>
                    <div className="text-xs text-n-500 mb-1">常见错误</div>
                    <ul className="bg-danger-soft/40 p-3 rounded text-sm text-n-700 list-disc list-inside space-y-1">
                      {viewQuestion.common_errors.map((e, i) => <li key={i}>{e}</li>)}
                    </ul>
                  </div>
                )}
                <div className="text-xs text-n-400 tabular">创建时间：{viewQuestion.created_at}</div>
              </div>
              <div className="px-6 py-3 border-t flex justify-end gap-2">
                <button
                  onClick={() => handleDelete(viewQuestion.id)}
                  className="px-4 py-2 text-sm text-danger hover:bg-danger-soft rounded"
                >
                  删除
                </button>
                <button
                  onClick={() => setViewQuestion(null)}
                  className="px-4 py-2 text-sm bg-teacher text-white rounded hover:bg-teacher-fg"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

function KpiBox({ label, count, highlight }: { label: string; count: number; highlight?: boolean }) {
  return (
    <div className={`px-4 py-2.5 rounded-lg border ${highlight ? 'bg-teacher-soft border-teacher/30' : 'bg-white border-n-200'}`}>
      <div className="text-xs text-n-500">{label}</div>
      <div className={`text-xl font-bold tabular ${highlight ? 'text-teacher' : 'text-n-800'}`}>{count}</div>
    </div>
  )
}
