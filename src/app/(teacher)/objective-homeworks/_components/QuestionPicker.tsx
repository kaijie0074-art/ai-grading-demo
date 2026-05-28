'use client'

/**
 * P3-B: 从题库 / 试卷选题抽屉。
 * 自包含组件：内部管理题库/试卷数据拉取与勾选状态，确认时把选中的题目转成
 * QuestionForm[] 经 onConfirm 回调交给创建作业弹窗。只在 showPicker 为真时挂载。
 */

import { useState } from 'react'
import { useApi } from '@/hooks/useApi'
import { apiGet } from '@/lib/api-client'
import {
  type QuestionForm,
  type BankQuestion,
  type ExamImportItem,
  type ImportedQuestion,
  bankQuestionToForm,
  importedQuestionToForm,
} from './shared'

interface QuestionPickerProps {
  onClose: () => void
  onConfirm: (picked: QuestionForm[]) => void
}

export function QuestionPicker({ onClose, onConfirm }: QuestionPickerProps) {
  const [pickerTab, setPickerTab] = useState<'bank' | 'exam'>('bank')
  const [bankFilterSubject, setBankFilterSubject] = useState('')
  const [bankFilterGrade, setBankFilterGrade] = useState('')
  const [bankFilterKeyword, setBankFilterKeyword] = useState('')
  const [bankSelectedIds, setBankSelectedIds] = useState<Set<number>>(new Set())

  const [expandedExamId, setExpandedExamId] = useState<number | null>(null)
  const [examQuestionsCache, setExamQuestionsCache] = useState<Record<number, ImportedQuestion[]>>({})
  // 缓存每张试卷的 images_dir（如 "public/uploads/exam_xxx/images"），P3-B 选题时把 [图片N] 替换为完整 URL
  const [examImagesDirCache, setExamImagesDirCache] = useState<Record<number, string>>({})
  // 缓存每张试卷的 images_ext_map（{ "1": "jpeg", "2": "png" }）—— 防止 jpg/jpeg 图片被写成 .png 导致 404
  const [examExtMapCache, setExamExtMapCache] = useState<Record<number, Record<string, string>>>({})
  const [examSelectedIds, setExamSelectedIds] = useState<Set<number>>(new Set())

  // /api/questions 接口只支持 subject 过滤；关键词/年级过滤在前端做
  const bankUrl = `/api/questions?${new URLSearchParams(bankFilterSubject ? { subject: bankFilterSubject } : {}).toString()}`
  const { data: bankData, loading: bankLoading } = useApi<BankQuestion[]>(bankUrl)
  const bankQuestions = Array.isArray(bankData) ? bankData : []

  const { data: examData, loading: examLoading } = useApi<ExamImportItem[]>('/api/exam-imports')
  const examList = Array.isArray(examData) ? examData : []

  const toggleExam = async (examId: number) => {
    if (expandedExamId === examId) {
      setExpandedExamId(null)
      return
    }
    setExpandedExamId(examId)
    if (!examQuestionsCache[examId]) {
      try {
        const data = await apiGet<{
          imported_questions?: ImportedQuestion[]
          images_dir?: string
          images_ext_map?: string  // JSON 字符串
        }>(`/api/exam-imports/${examId}`)
        setExamQuestionsCache(prev => ({ ...prev, [examId]: data.imported_questions || [] }))
        // 缓存 images_dir，handlePickerConfirm 把 [图片N] 替换为绝对 URL 时用
        if (data.images_dir) {
          setExamImagesDirCache(prev => ({ ...prev, [examId]: data.images_dir! }))
        }
        // 缓存 ext map（DOCX 抽出来的 jpg/jpeg 图片真实扩展名），防止 [图片N] 被硬编码成 .png
        if (data.images_ext_map) {
          try {
            const parsed = JSON.parse(data.images_ext_map) as Record<string, string>
            if (parsed && typeof parsed === 'object') {
              setExamExtMapCache(prev => ({ ...prev, [examId]: parsed }))
            }
          } catch { /* 老数据 / 非法 JSON 时降级为 undefined，inlineImagePlaceholders 会回 .png */ }
        }
      } catch {
        setExamQuestionsCache(prev => ({ ...prev, [examId]: [] }))
      }
    }
  }

  const toggleBankSelect = (id: number) => {
    setBankSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleExamSelect = (id: number) => {
    setExamSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  // 前端过滤（接口只支持 subject）
  const filteredBank = bankQuestions.filter(q => {
    if (bankFilterGrade && q.grade !== bankFilterGrade) return false
    if (bankFilterKeyword) {
      const kw = bankFilterKeyword.toLowerCase()
      const hay = `${q.question_text} ${q.knowledge_point} ${q.subject}`.toLowerCase()
      if (!hay.includes(kw)) return false
    }
    return true
  })

  const handlePickerConfirm = () => {
    const picked: QuestionForm[] = []
    // 题库（用 forEach 兼容 ES5 target）
    bankSelectedIds.forEach(id => {
      const q = bankQuestions.find(x => x.id === id)
      if (q) picked.push(bankQuestionToForm(q))
    })
    // 试卷
    examSelectedIds.forEach(id => {
      let found: ImportedQuestion | undefined
      let foundExamId: number | null = null
      for (const [examIdStr, arr] of Object.entries(examQuestionsCache)) {
        const f = arr.find(x => x.id === id)
        if (f) { found = f; foundExamId = Number(examIdStr); break }
      }
      if (found) {
        const imagesDir = foundExamId !== null ? (examImagesDirCache[foundExamId] || '') : ''
        const extMap = foundExamId !== null ? (examExtMapCache[foundExamId] || null) : null
        picked.push(importedQuestionToForm(found, imagesDir, extMap))
      }
    })
    onConfirm(picked)
  }

  const totalPicked = bankSelectedIds.size + examSelectedIds.size

  return (
    <div className="fixed inset-0 bg-black/50 z-[60] flex justify-end" onClick={onClose}>
      <div
        className="bg-white w-full max-w-3xl h-full flex flex-col shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* 头 */}
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">📚 从题库/试卷选题</h3>
            <p className="text-xs text-n-500 mt-0.5">勾选要加入作业的题目，每题默认 5 分</p>
          </div>
          <button onClick={onClose} className="text-n-400 hover:text-n-700 text-xl">×</button>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 border-b flex gap-4">
          <button
            onClick={() => setPickerTab('bank')}
            className={`pb-2 text-sm font-medium border-b-2 ${pickerTab === 'bank' ? 'text-teacher border-teacher' : 'text-n-500 border-transparent hover:text-n-800'}`}
          >
            题库 {bankSelectedIds.size > 0 ? `(${bankSelectedIds.size})` : ''}
          </button>
          <button
            onClick={() => setPickerTab('exam')}
            className={`pb-2 text-sm font-medium border-b-2 ${pickerTab === 'exam' ? 'text-teacher border-teacher' : 'text-n-500 border-transparent hover:text-n-800'}`}
          >
            已导入试卷 {examSelectedIds.size > 0 ? `(${examSelectedIds.size})` : ''}
          </button>
        </div>

        {/* 内容区 */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {pickerTab === 'bank' && (
            <div>
              {/* 筛选 */}
              <div className="flex flex-wrap gap-2 mb-3 items-center">
                <select
                  value={bankFilterSubject}
                  onChange={e => setBankFilterSubject(e.target.value)}
                  className="border rounded px-2 py-1 text-sm"
                >
                  <option value="">全部学科</option>
                  {Array.from(new Set(bankQuestions.map(q => q.subject).filter(Boolean))).map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <select
                  value={bankFilterGrade}
                  onChange={e => setBankFilterGrade(e.target.value)}
                  className="border rounded px-2 py-1 text-sm"
                >
                  <option value="">全部年级</option>
                  {Array.from(new Set(bankQuestions.map(q => q.grade).filter(Boolean))).map(g => (
                    <option key={g} value={g}>{g}</option>
                  ))}
                </select>
                <input
                  type="text"
                  value={bankFilterKeyword}
                  onChange={e => setBankFilterKeyword(e.target.value)}
                  placeholder="搜索题干/知识点"
                  className="border rounded px-2 py-1 text-sm flex-1 min-w-[160px]"
                />
                <span className="text-xs text-n-500 tabular">{filteredBank.length} 道</span>
              </div>

              {bankLoading ? (
                <p className="text-center text-n-400 text-sm py-6">加载中...</p>
              ) : filteredBank.length === 0 ? (
                <p className="text-center text-n-400 text-sm py-6">题库暂无题目，请先去"题库管理"页上传文档</p>
              ) : (
                <ul className="divide-y border rounded-lg overflow-hidden">
                  {filteredBank.slice(0, 200).map(q => (
                    <li
                      key={q.id}
                      onClick={() => toggleBankSelect(q.id)}
                      className={`px-3 py-2 cursor-pointer hover:bg-n-50 flex items-start gap-3 ${
                        bankSelectedIds.has(q.id) ? 'bg-teacher-soft' : ''
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={bankSelectedIds.has(q.id)}
                        onChange={() => toggleBankSelect(q.id)}
                        onClick={e => e.stopPropagation()}
                        className="mt-1"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm text-n-800 line-clamp-2">{q.question_text || '(空题干)'}</div>
                        <div className="text-xs text-n-500 mt-0.5 flex flex-wrap gap-2">
                          {q.subject && <span>{q.subject}</span>}
                          {q.grade && <span>· {q.grade}</span>}
                          {q.knowledge_point && <span>· {q.knowledge_point}</span>}
                          <span>· 难度 {q.difficulty}</span>
                          <span className="text-n-400">· 答案 {q.standard_answer || '-'}</span>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {filteredBank.length > 200 && (
                <p className="text-center text-xs text-n-400 mt-2">仅显示前 200 条，请用筛选缩小范围</p>
              )}
            </div>
          )}

          {pickerTab === 'exam' && (
            <div>
              {examLoading ? (
                <p className="text-center text-n-400 text-sm py-6">加载中...</p>
              ) : examList.length === 0 ? (
                <p className="text-center text-n-400 text-sm py-6">尚无已导入的试卷，请先去"试卷导入"页上传</p>
              ) : (
                <ul className="space-y-2">
                  {examList.map(ex => (
                    <li key={ex.id} className="border rounded-lg overflow-hidden">
                      <button
                        onClick={() => toggleExam(ex.id)}
                        className="w-full px-3 py-2 bg-n-50 flex items-center justify-between text-left hover:bg-n-100"
                      >
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-n-800 truncate">{ex.file_name}</div>
                          <div className="text-xs text-n-500 mt-0.5">
                            {ex.subject || '未标科目'}
                            {ex.grade && ` · ${ex.grade}`}
                            {ex.class_name && ` · ${ex.class_name}`}
                            <span className="ml-2">· {ex.imported_count} 题</span>
                            <span className={`ml-2 px-1.5 py-0.5 rounded text-xs ${
                              ex.status === 'parsed' ? 'bg-success-soft text-success' :
                              ex.status === 'parse_failed' ? 'bg-danger-soft text-danger' :
                              'bg-info-soft text-info'
                            }`}>{ex.status}</span>
                          </div>
                        </div>
                        <span className="text-n-400 text-sm">{expandedExamId === ex.id ? '▼' : '▶'}</span>
                      </button>
                      {expandedExamId === ex.id && (
                        <div className="px-3 py-2 bg-white">
                          {(examQuestionsCache[ex.id] || []).length === 0 ? (
                            <p className="text-xs text-n-400 py-2 text-center">该试卷暂无已解析题目（去试卷导入页点击"解析"）</p>
                          ) : (
                            <ul className="divide-y">
                              {(examQuestionsCache[ex.id] || []).map(q => (
                                <li
                                  key={q.id}
                                  onClick={() => toggleExamSelect(q.id)}
                                  className={`px-2 py-2 cursor-pointer hover:bg-n-50 flex items-start gap-2 ${
                                    examSelectedIds.has(q.id) ? 'bg-teacher-soft' : ''
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={examSelectedIds.has(q.id)}
                                    onChange={() => toggleExamSelect(q.id)}
                                    onClick={e => e.stopPropagation()}
                                    className="mt-1"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm text-n-800 line-clamp-2">{q.question_text || '(空题干)'}</div>
                                    <div className="text-xs text-n-500 mt-0.5 flex flex-wrap gap-2">
                                      <span>{q.question_type === 'choice' ? '选择题' : q.question_type === 'blank' ? '填空题' : '未知题型'}</span>
                                      {q.knowledge_point && <span>· {q.knowledge_point}</span>}
                                      {q.difficulty && <span>· {q.difficulty}</span>}
                                      <span className="text-n-400">· 答案 {q.standard_answer || '-'}</span>
                                    </div>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* 底部确定 */}
        <div className="border-t px-6 py-3 flex items-center justify-between bg-n-50">
          <span className="text-sm text-n-600">已选 <strong className="text-teacher">{totalPicked}</strong> 题</span>
          <div className="flex gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 border rounded-lg hover:bg-white text-sm"
            >
              取消
            </button>
            <button
              onClick={handlePickerConfirm}
              disabled={totalPicked === 0}
              className="px-4 py-2 bg-teacher text-white rounded-lg hover:bg-teacher-fg disabled:opacity-50 text-sm"
            >
              加入作业（{totalPicked} 题）
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
