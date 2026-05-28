'use client'

import { useState, useEffect, useCallback } from 'react'
import { useParams } from 'next/navigation'
import { logger } from '@/lib/logger'
import { apiGet, apiSend, errorMessage } from '@/lib/api-client'
import { useToast, useConfirm } from '@/components/ui'
import {
  ImportedQuestion,
  GeneratedQuestion,
  ExamImportData,
  HomeworkItem,
  ClassItem,
} from './_components/shared'
import { ImportedQuestionsSection, GeneratedQuestionsSection } from './_components/QuestionSections'
import { CreateHomeworkModal, AddHomeworkModal } from './_components/HomeworkModals'
import { FileInfoCard, ImagesPreview, UploadedPanel, StatusPanel } from './_components/PhasePanels'

/**
 * 试卷导入详情页：保留全部页面 state、数据获取与动作处理（state 高度耦合，无法干净外移）。
 * 展示型子组件（题目卡片、作业 modal、阶段面板）拆分在 _components/ 下（原 1153 行单文件）。
 */
export default function ExamImportDetailPage() {
  const params = useParams()
  const id = params.id as string
  const toast = useToast()
  const confirm = useConfirm()

  const [data, setData] = useState<ExamImportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState(false)
  const [selectedImported, setSelectedImported] = useState<Set<number>>(new Set())
  const [selectedGenerated, setSelectedGenerated] = useState<Set<number>>(new Set())
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingType, setEditingType] = useState<'imported' | 'generated' | null>(null)
  const [editForm, setEditForm] = useState<Record<string, string>>({})
  const [generateCount, setGenerateCount] = useState(3)
  const [targetType, setTargetType] = useState('same')
  const [difficulty, setDifficulty] = useState('same')

  // 作业相关 modal
  const [showCreateHw, setShowCreateHw] = useState(false)
  const [showAddHw, setShowAddHw] = useState(false)
  const [hwForm, setHwForm] = useState({ title: '', class_id: '', subject: '', deadline: '', description: '' })
  const [draftHomeworks, setDraftHomeworks] = useState<HomeworkItem[]>([])
  const [addHwId, setAddHwId] = useState('')
  const [classes, setClasses] = useState<ClassItem[]>([])
  const [modalError, setModalError] = useState('')
  const [showImages, setShowImages] = useState(false)

  const fetchData = useCallback(async () => {
    try {
      const d = await apiGet<ExamImportData>(`/api/exam-imports/${id}`)
      setData(d)
    } catch (err) {
      logger.error(err)
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // 解析
  async function handleParse() {
    setActionLoading(true)
    try {
      await apiSend(`/api/exam-imports/${id}/parse`, 'POST')
    } catch (err) {
      toast(errorMessage(err, '解析失败'), 'error')
    } finally {
      await fetchData()
      setActionLoading(false)
    }
  }

  // AI 推断公式
  async function handleInferEquations() {
    setActionLoading(true)
    try {
      const d = await apiSend<{ message?: string }>(`/api/exam-imports/${id}/infer-equations`, 'POST')
      if (d?.message) toast(d.message, 'success')
    } catch (err) {
      toast(errorMessage(err, '推断失败'), 'error')
    } finally {
      await fetchData()
      setActionLoading(false)
    }
  }

  // 生成同类题
  async function handleGenerate() {
    const ids = Array.from(selectedImported)
    if (ids.length === 0) return
    setActionLoading(true)
    try {
      const d = await apiSend<{ message?: string }>(`/api/exam-imports/${id}/generate`, 'POST', {
        question_ids: ids,
        count_per_question: generateCount,
        target_type: targetType,
        difficulty,
      })
      if (d?.message) toast(d.message, 'success')
      setSelectedImported(new Set())
    } catch (err) {
      toast(errorMessage(err, '生成失败'), 'error')
    } finally {
      await fetchData()
      setActionLoading(false)
    }
  }

  // 编辑导入题
  function startEditImported(q: ImportedQuestion) {
    setEditingId(q.id)
    setEditingType('imported')
    setEditForm({
      question_type: q.question_type,
      question_text: q.question_text,
      options: q.options,
      standard_answer: q.standard_answer,
      explanation: q.explanation,
      knowledge_point: q.knowledge_point,
      difficulty: q.difficulty,
    })
  }

  // 编辑生成题
  function startEditGenerated(q: GeneratedQuestion) {
    setEditingId(q.id)
    setEditingType('generated')
    setEditForm({
      question_type: q.question_type,
      question_text: q.question_text,
      options: q.options,
      standard_answer: q.standard_answer,
      acceptable_answers: q.acceptable_answers,
      explanation: q.explanation,
      knowledge_point: q.knowledge_point,
      difficulty: q.difficulty,
      similarity_note: q.similarity_note,
    })
  }

  async function handleSaveEdit() {
    if (!editingId || !editingType) return
    const url = editingType === 'imported'
      ? `/api/imported-questions/${editingId}`
      : `/api/generated-questions/${editingId}`
    try {
      await apiSend(url, 'PUT', editForm)
      setEditingId(null)
      setEditingType(null)
      await fetchData()
    } catch (err) {
      toast(errorMessage(err, '保存失败'), 'error')
    }
  }

  async function handleDeleteImported(qid: number) {
    if (!(await confirm({ message: '确定删除此题？', danger: true }))) return
    try {
      await apiSend(`/api/imported-questions/${qid}`, 'DELETE')
      setSelectedImported(prev => { const s = new Set(prev); s.delete(qid); return s })
      await fetchData()
    } catch (err) { toast(errorMessage(err, '删除失败'), 'error') }
  }

  async function handleDeleteGenerated(qid: number) {
    if (!(await confirm({ message: '确定删除此题？', danger: true }))) return
    try {
      await apiSend(`/api/generated-questions/${qid}`, 'DELETE')
      setSelectedGenerated(prev => { const s = new Set(prev); s.delete(qid); return s })
      await fetchData()
    } catch (err) { toast(errorMessage(err, '删除失败'), 'error') }
  }

  // 全选/取消全选
  function toggleSelectAllImported() {
    if (!data) return
    if (selectedImported.size === data.imported_questions.length) {
      setSelectedImported(new Set())
    } else {
      setSelectedImported(new Set(data.imported_questions.map(q => q.id)))
    }
  }

  function toggleSelectAllGenerated() {
    if (!data) return
    const selectable = data.generated_questions.filter(q => q.status === 'draft')
    if (selectedGenerated.size === selectable.length) {
      setSelectedGenerated(new Set())
    } else {
      setSelectedGenerated(new Set(selectable.map(q => q.id)))
    }
  }

  // 保存到题库
  async function handleSaveToBank() {
    const ids = Array.from(selectedGenerated)
    if (ids.length === 0) return
    setActionLoading(true)
    try {
      const d = await apiSend<{ message?: string }>('/api/generated-questions/save-to-bank', 'POST', { question_ids: ids })
      if (d?.message) toast(d.message, 'success')
      setSelectedGenerated(new Set())
      await fetchData()
    } catch (err) {
      toast(errorMessage(err, '保存失败'), 'error')
    } finally {
      setActionLoading(false)
    }
  }

  // 打开创建作业 modal
  async function openCreateHw() {
    setModalError('')
    setHwForm({
      title: '',
      class_id: data?.class_id ? String(data.class_id) : '',
      subject: data?.subject || '',
      deadline: '',
      description: '',
    })
    try {
      setClasses(await apiGet<ClassItem[]>('/api/classes'))
    } catch { /* ignore */ }
    setShowCreateHw(true)
  }

  async function handleCreateHw() {
    if (!hwForm.title.trim()) { setModalError('请填写作业标题'); return }
    if (!hwForm.class_id) { setModalError('请选择班级'); return }
    setModalError('')
    setActionLoading(true)
    try {
      const d = await apiSend<{ message?: string }>('/api/generated-questions/create-homework', 'POST', {
        question_ids: Array.from(selectedGenerated),
        ...hwForm,
        class_id: parseInt(hwForm.class_id),
      })
      if (d?.message) toast(d.message, 'success')
      setShowCreateHw(false)
      setSelectedGenerated(new Set())
      await fetchData()
    } catch (err) {
      setModalError(errorMessage(err, '创建失败'))
    } finally {
      setActionLoading(false)
    }
  }

  // 打开加入已有作业 modal
  async function openAddHw() {
    setModalError('')
    setAddHwId('')
    try {
      const all = await apiGet<HomeworkItem[]>('/api/objective-homeworks')
      setDraftHomeworks(all.filter(h => h.status === 'draft'))
    } catch { /* ignore */ }
    setShowAddHw(true)
  }

  async function handleAddToHw() {
    if (!addHwId) { setModalError('请选择作业'); return }
    setModalError('')
    setActionLoading(true)
    try {
      const d = await apiSend<{ message?: string }>('/api/generated-questions/add-to-homework', 'POST', {
        question_ids: Array.from(selectedGenerated),
        homework_id: parseInt(addHwId),
      })
      if (d?.message) toast(d.message, 'success')
      setShowAddHw(false)
      setSelectedGenerated(new Set())
      await fetchData()
    } catch (err) {
      setModalError(errorMessage(err, '添加失败'))
    } finally {
      setActionLoading(false)
    }
  }

  // 题目勾选切换
  function toggleSelectImported(qid: number, checked: boolean) {
    setSelectedImported(prev => {
      const s = new Set(prev)
      if (checked) s.add(qid)
      else s.delete(qid)
      return s
    })
  }

  function toggleSelectGenerated(qid: number, checked: boolean) {
    setSelectedGenerated(prev => {
      const s = new Set(prev)
      if (checked) s.add(qid)
      else s.delete(qid)
      return s
    })
  }

  function cancelEdit() {
    setEditingId(null)
    setEditingType(null)
  }

  if (loading) {
    return <div className="max-w-6xl mx-auto px-4 py-20 text-center text-n-500">加载中...</div>
  }

  if (!data) {
    return <div className="max-w-6xl mx-auto px-4 py-20 text-center text-n-500">记录不存在</div>
  }

  // Phase detection
  const isParsed = data.status === 'parsed'
  const isCompleted = data.status === 'completed'
  const isGenerating = data.status === 'generating'
  const isParsing = data.status === 'parsing'
  const isUploaded = data.status === 'uploaded' || data.status === 'parse_failed'
  const showImported = isParsed || isCompleted
  const showGenerated = isCompleted

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <a href="/exam-imports" className="text-n-500 hover:text-n-700">&larr; 返回列表</a>
        <h1 className="text-2xl font-bold truncate">{data.file_name}</h1>
      </div>

      {/* 文件信息 */}
      <FileInfoCard data={data} />

      {/* 文档图片预览 */}
      <ImagesPreview data={data} showImages={showImages} onToggle={() => setShowImages(!showImages)} />

      {/* Phase 1: 已上传 / 解析失败 - 显示开始解析按钮 */}
      {isUploaded && (
        <UploadedPanel
          data={data}
          actionLoading={actionLoading}
          onParse={handleParse}
          onInferEquations={handleInferEquations}
        />
      )}

      {/* Phase 2: 解析中 */}
      {isParsing && <StatusPanel text="AI 正在解析试卷，请稍候..." />}

      {/* Phase 4: 生成中 */}
      {isGenerating && <StatusPanel text="AI 正在生成同类题，请稍候..." />}

      {/* Phase 3 & 5: 导入的题目列表 */}
      {showImported && (
        <ImportedQuestionsSection
          data={data}
          isParsed={isParsed}
          actionLoading={actionLoading}
          selectedImported={selectedImported}
          generateCount={generateCount}
          setGenerateCount={setGenerateCount}
          targetType={targetType}
          setTargetType={setTargetType}
          difficulty={difficulty}
          setDifficulty={setDifficulty}
          editingId={editingId}
          editingType={editingType}
          editForm={editForm}
          setEditForm={setEditForm}
          onToggleSelectAll={toggleSelectAllImported}
          onGenerate={handleGenerate}
          onToggleSelect={toggleSelectImported}
          onStartEdit={startEditImported}
          onDelete={handleDeleteImported}
          onSaveEdit={handleSaveEdit}
          onCancelEdit={cancelEdit}
        />
      )}

      {/* Phase 5: 生成的同类题 */}
      {showGenerated && (
        <GeneratedQuestionsSection
          data={data}
          actionLoading={actionLoading}
          selectedGenerated={selectedGenerated}
          editingId={editingId}
          editingType={editingType}
          editForm={editForm}
          setEditForm={setEditForm}
          onToggleSelectAll={toggleSelectAllGenerated}
          onSaveToBank={handleSaveToBank}
          onOpenCreateHw={openCreateHw}
          onOpenAddHw={openAddHw}
          onToggleSelect={toggleSelectGenerated}
          onStartEdit={startEditGenerated}
          onDelete={handleDeleteGenerated}
          onSaveEdit={handleSaveEdit}
          onCancelEdit={cancelEdit}
        />
      )}

      {/* 创建作业 Modal */}
      {showCreateHw && (
        <CreateHomeworkModal
          hwForm={hwForm}
          setHwForm={setHwForm}
          classes={classes}
          modalError={modalError}
          actionLoading={actionLoading}
          onClose={() => setShowCreateHw(false)}
          onSubmit={handleCreateHw}
        />
      )}

      {/* 加入已有作业 Modal */}
      {showAddHw && (
        <AddHomeworkModal
          addHwId={addHwId}
          setAddHwId={setAddHwId}
          draftHomeworks={draftHomeworks}
          modalError={modalError}
          actionLoading={actionLoading}
          onClose={() => setShowAddHw(false)}
          onSubmit={handleAddToHw}
        />
      )}
    </div>
  )
}
