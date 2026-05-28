'use client'

/**
 * 创建客观题作业弹窗：作业基础信息 + 题目列表编辑 + 文档导入。
 * 自管表单与题目 state；保存逻辑沿用原 fetch，成功后回调 onCreated 让列表刷新。
 * P3-B 选题抽屉由内嵌的 QuestionPicker 提供。
 */

import { useState } from 'react'
import { apiSend, errorMessage } from '@/lib/api-client'
import { useToast } from '@/components/ui'
import { useFileDrop } from '@/hooks/useFileDrop'
import {
  type ClassItem,
  type QuestionForm,
  emptyQuestion,
} from './shared'
import { QuestionPicker } from './QuestionPicker'

interface CreateHomeworkModalProps {
  classes: ClassItem[]
  onClose: () => void
  onCreated: () => void
}

export function CreateHomeworkModal({ classes, onClose, onCreated }: CreateHomeworkModalProps) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const [importing, setImporting] = useState(false)

  const [formTitle, setFormTitle] = useState('')
  const [formClassId, setFormClassId] = useState('')
  const [formSubject, setFormSubject] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [questions, setQuestions] = useState<QuestionForm[]>([emptyQuestion()])
  // 作业模式：'objective' 题目作业 / 'notice' 仅文字通知（学生只读看说明）
  const [mode, setMode] = useState<'objective' | 'notice'>('objective')

  // P3-B: 题库/试卷选题抽屉
  const [showPicker, setShowPicker] = useState(false)

  const addQuestion = () => {
    setQuestions([...questions, emptyQuestion()])
  }

  const removeQuestion = (index: number) => {
    if (questions.length <= 1) return
    setQuestions(questions.filter((_, i) => i !== index))
  }

  const updateQuestion = (index: number, field: keyof QuestionForm, value: unknown) => {
    const updated = [...questions]
    updated[index] = { ...updated[index], [field]: value }
    setQuestions(updated)
  }

  const updateOption = (qIndex: number, oIndex: number, value: string) => {
    const updated = [...questions]
    const opts = [...updated[qIndex].options]
    opts[oIndex] = value
    updated[qIndex] = { ...updated[qIndex], options: opts }
    setQuestions(updated)
  }

  const handleSave = async () => {
    if (!formTitle || !formClassId) return
    if (mode === 'notice') {
      // 仅文字通知模式：只需要 description 内容
      if (!formDescription.trim()) {
        toast('请填写"作业说明"内容（这是学生看到的通知文字）', 'error')
        return
      }
    } else {
      // 题目作业模式：每道题都要题干 + 答案
      if (questions.length === 0) return
      for (const q of questions) {
        if (!q.question_text || !q.standard_answer) return
        if (q.question_type === 'choice' && q.options.some(o => !o.trim())) return
      }
    }

    setSaving(true)
    try {
      await apiSend('/api/objective-homeworks', 'POST', {
        title: formTitle,
        class_id: Number(formClassId),
        subject: formSubject,
        description: formDescription,
        questions: mode === 'notice' ? [] : questions,
      })
      onCreated()
    } catch (err) {
      toast(errorMessage(err, '创建失败'), 'error')
    } finally {
      setSaving(false)
    }
  }

  // P3-B: 选题抽屉确认 —— 把选中的题目转换结果追加到题目列表
  const handlePickerConfirm = (picked: QuestionForm[]) => {
    if (picked.length === 0) {
      setShowPicker(false)
      return
    }
    // 追加到题目列表（若当前只有 1 道空题，替换它）
    const isInitialEmpty = questions.length === 1 && !questions[0].question_text.trim() && !questions[0].standard_answer.trim()
    setQuestions(isInitialEmpty ? picked : [...questions, ...picked])
    setShowPicker(false)
  }

  const handleImportDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    importDocument(file)
  }

  const importDocument = async (file: File) => {
    setImporting(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      const res = await fetch('/api/objective-homeworks/import-document', {
        method: 'POST',
        body: formData,
      })
      const data = await res.json()
      if (!res.ok) {
        toast(data.error || '导入失败', 'error')
        return
      }
      if (data.questions && data.questions.length > 0) {
        const imported: QuestionForm[] = data.questions.map((q: Record<string, unknown>) => ({
          question_type: q.question_type === 'blank' ? 'blank' : 'choice',
          question_text: q.question_text || '',
          options: Array.isArray(q.options) && q.options.length > 0 ? q.options : ['', '', '', ''],
          standard_answer: q.standard_answer || '',
          acceptable_answers: q.acceptable_answers || '',
          knowledge_point: q.knowledge_point || '',
          explanation: q.explanation || '',
          score: q.score || 5,
        }))
        setQuestions(imported)
        toast(`成功导入 ${imported.length} 道题目，请检查并补充信息后提交`, 'success')
      } else {
        toast('文档中未识别到客观题，请检查文档内容', 'error')
      }
    } catch {
      toast('导入失败，请重试', 'error')
    }
    setImporting(false)
  }

  // 支持把 PDF/Word 从微信 / 桌面直接拖进弹窗导入题目
  const { dragging, dropHandlers } = useFileDrop(files => {
    if (files[0]) importDocument(files[0])
  }, importing)

  return (
    <>
      {/* P3-B: 题库/试卷选题抽屉 */}
      {showPicker && (
        <QuestionPicker
          onClose={() => setShowPicker(false)}
          onConfirm={handlePickerConfirm}
        />
      )}

      {/* 创建作业弹窗 */}
      <div className="fixed inset-0 bg-black/50 flex items-start justify-center pt-10 z-50 overflow-y-auto">
        <div {...dropHandlers} className="relative bg-white rounded-lg shadow-xl w-full max-w-3xl mx-4 mb-10">
          {dragging && (
            <div className="absolute inset-0 z-10 rounded-lg bg-teacher-soft/95 border-2 border-dashed border-teacher flex items-center justify-center pointer-events-none">
              <div className="text-center">
                <div className="text-[15px] font-semibold text-teacher-fg">松开即可导入题目</div>
                <div className="text-[12.5px] text-n-500 mt-1">支持 PDF / Word / 图片，可从微信直接拖入</div>
              </div>
            </div>
          )}
          <div className="p-6 border-b">
            <h2 className="text-xl font-bold">创建作业</h2>
            {/* 模式切换条：题目作业 vs 仅文字通知 */}
            <div className="mt-3 inline-flex border border-n-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setMode('objective')}
                className={`px-4 py-1.5 text-[13px] ${mode === 'objective' ? 'bg-teacher text-white' : 'bg-white text-n-600 hover:bg-n-50'}`}
              >📝 题目作业</button>
              <button
                type="button"
                onClick={() => setMode('notice')}
                className={`px-4 py-1.5 text-[13px] ${mode === 'notice' ? 'bg-teacher text-white' : 'bg-white text-n-600 hover:bg-n-50'}`}
              >🗒️ 仅文字通知</button>
            </div>
            <p className="mt-1.5 text-[12px] text-n-500">
              {mode === 'objective'
                ? '出选题题目，学生在链接里作答，系统自动批改统计'
                : '只发一段文字通知（如"今晚做练习册 P30-35"、"复习第三章"等），学生看说明即可，不需作答'}
            </p>
          </div>
          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">作业名称 *</label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={e => setFormTitle(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2"
                  placeholder={mode === 'notice' ? '例：今晚作业 / 周末复习提醒' : '例：第三章选择填空练习'}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-n-700 mb-1">班级 *</label>
                <select
                  value={formClassId}
                  onChange={e => setFormClassId(e.target.value)}
                  className="w-full border rounded-lg px-3 py-2"
                >
                  <option value="">选择班级</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              {mode === 'objective' ? (
                <>
                  <div>
                    <label className="block text-sm font-medium text-n-700 mb-1">学科</label>
                    <input
                      type="text"
                      value={formSubject}
                      onChange={e => setFormSubject(e.target.value)}
                      className="w-full border rounded-lg px-3 py-2"
                      placeholder="例：数学"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-n-700 mb-1">作业说明</label>
                    <input
                      type="text"
                      value={formDescription}
                      onChange={e => setFormDescription(e.target.value)}
                      className="w-full border rounded-lg px-3 py-2"
                      placeholder="可选"
                    />
                  </div>
                </>
              ) : (
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-n-700 mb-1">通知内容 *</label>
                  <textarea
                    value={formDescription}
                    onChange={e => setFormDescription(e.target.value)}
                    className="w-full border rounded-lg px-3 py-2 leading-relaxed"
                    rows={8}
                    placeholder={'例：\n今晚作业\n1. 完成练习册 P30-P35\n2. 错题本订正第 12-15 题\n3. 预习第四章\n\n明天上课检查。'}
                  />
                  <p className="mt-1 text-[12px] text-n-400">学生打开链接后将直接看到这段文字，无需作答</p>
                </div>
              )}
            </div>

            {mode === 'objective' && <div className="border-t pt-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-lg font-semibold">题目列表</h3>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => setShowPicker(true)}
                    className="px-3 py-1 bg-teacher text-white rounded hover:bg-teacher-fg text-sm"
                    type="button"
                  >
                    📚 从题库/试卷选题
                  </button>
                  <label className={`px-3 py-1 bg-success-soft text-success rounded text-sm cursor-pointer ${importing ? 'opacity-50 pointer-events-none' : ''}`}>
                    {importing ? '导入中...' : '导入 PDF/Word/图片'}
                    <input
                      type="file"
                      accept=".pdf,.docx,image/*"
                      onChange={handleImportDocument}
                      className="hidden"
                    />
                  </label>
                  <button
                    onClick={addQuestion}
                    className="px-3 py-1 bg-info-soft text-info rounded hover:bg-teacher-soft text-sm"
                  >
                    + 添加题目
                  </button>
                </div>
              </div>

              {questions.map((q, qi) => (
                <div key={qi} className="border rounded-lg p-4 mb-3 bg-n-50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-n-700">第 {qi + 1} 题</span>
                    <div className="flex items-center gap-2">
                      <select
                        value={q.question_type}
                        onChange={e => updateQuestion(qi, 'question_type', e.target.value)}
                        className="border rounded px-2 py-1 text-sm"
                      >
                        <option value="choice">选择题</option>
                        <option value="blank">填空题</option>
                      </select>
                      <input
                        type="number"
                        value={q.score}
                        onChange={e => updateQuestion(qi, 'score', Number(e.target.value))}
                        className="w-16 border rounded px-2 py-1 text-sm text-center"
                        min="0"
                        step="0.5"
                      />
                      <span className="text-sm text-n-500">分</span>
                      {questions.length > 1 && (
                        <button onClick={() => removeQuestion(qi)} className="text-danger hover:text-danger text-sm">
                          删除
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mb-2">
                    <input
                      type="text"
                      value={q.question_text}
                      onChange={e => updateQuestion(qi, 'question_text', e.target.value)}
                      className="w-full border rounded px-3 py-2 text-sm"
                      placeholder="题干 *"
                    />
                  </div>

                  {q.question_type === 'choice' && (
                    <div className="grid grid-cols-2 gap-2 mb-2">
                      {q.options.map((opt, oi) => (
                        <div key={oi} className="flex items-center gap-2">
                          <span className="text-sm font-medium text-n-600">{String.fromCharCode(65 + oi)}.</span>
                          <input
                            type="text"
                            value={opt}
                            onChange={e => updateOption(qi, oi, e.target.value)}
                            className="flex-1 border rounded px-2 py-1 text-sm"
                            placeholder={`选项 ${String.fromCharCode(65 + oi)}`}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 mb-2">
                    <div>
                      <label className="text-xs text-n-500">标准答案 *</label>
                      <input
                        type="text"
                        value={q.standard_answer}
                        onChange={e => updateQuestion(qi, 'standard_answer', e.target.value)}
                        className="w-full border rounded px-2 py-1 text-sm"
                        placeholder={q.question_type === 'choice' ? '如: A' : '正确答案'}
                      />
                    </div>
                    {q.question_type === 'blank' && (
                      <div>
                        <label className="text-xs text-n-500">可接受答案（用 | 分隔）</label>
                        <input
                          type="text"
                          value={q.acceptable_answers}
                          onChange={e => updateQuestion(qi, 'acceptable_answers', e.target.value)}
                          className="w-full border rounded px-2 py-1 text-sm"
                          placeholder="答案2|答案3"
                        />
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-xs text-n-500">知识点</label>
                      <input
                        type="text"
                        value={q.knowledge_point}
                        onChange={e => updateQuestion(qi, 'knowledge_point', e.target.value)}
                        className="w-full border rounded px-2 py-1 text-sm"
                        placeholder="可选"
                      />
                    </div>
                    <div>
                      <label className="text-xs text-n-500">解析</label>
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={e => updateQuestion(qi, 'explanation', e.target.value)}
                        className="w-full border rounded px-2 py-1 text-sm"
                        placeholder="可选"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>}
          </div>

          <div className="p-6 border-t flex justify-end gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 border rounded-lg hover:bg-n-50"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="px-4 py-2 bg-teacher text-white rounded-lg hover:bg-teacher-fg disabled:opacity-50"
            >
              {saving ? '保存中...' : '创建作业'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
