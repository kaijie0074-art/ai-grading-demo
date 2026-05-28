'use client'

/**
 * 导入题列表区 / 生成题列表区：含工具栏（全选、生成参数、批量操作按钮）与卡片列表。
 * 纯展示型组件，所有 state 与回调由 page.tsx 通过 props 传入。
 */

import { ImportedQuestion, GeneratedQuestion, ExamImportData } from './shared'
import { ImportedQuestionCard, GeneratedQuestionCard } from './QuestionCards'

interface ImportedSectionProps {
  data: ExamImportData
  isParsed: boolean
  actionLoading: boolean
  selectedImported: Set<number>
  generateCount: number
  setGenerateCount: (n: number) => void
  targetType: string
  setTargetType: (t: string) => void
  difficulty: string
  setDifficulty: (d: string) => void
  editingId: number | null
  editingType: 'imported' | 'generated' | null
  editForm: Record<string, string>
  setEditForm: (form: Record<string, string>) => void
  onToggleSelectAll: () => void
  onGenerate: () => void
  onToggleSelect: (id: number, checked: boolean) => void
  onStartEdit: (q: ImportedQuestion) => void
  onDelete: (id: number) => void
  onSaveEdit: () => void
  onCancelEdit: () => void
}

export function ImportedQuestionsSection({
  data,
  isParsed,
  actionLoading,
  selectedImported,
  generateCount,
  setGenerateCount,
  targetType,
  setTargetType,
  difficulty,
  setDifficulty,
  editingId,
  editingType,
  editForm,
  setEditForm,
  onToggleSelectAll,
  onGenerate,
  onToggleSelect,
  onStartEdit,
  onDelete,
  onSaveEdit,
  onCancelEdit,
}: ImportedSectionProps) {
  return (
    <div className="mb-8">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold">
          导入的题目
          <span className="text-sm font-normal text-n-500 ml-2">
            共 {data.imported_questions.length} 题
          </span>
        </h2>
        <div className="flex items-center gap-3">
          <button onClick={onToggleSelectAll} className="text-sm text-teacher-fg hover:underline">
            {selectedImported.size === data.imported_questions.length ? '取消全选' : '全选'}
          </button>
          {isParsed && (
            <div className="flex items-center gap-2">
              <select
                value={generateCount}
                onChange={e => setGenerateCount(parseInt(e.target.value))}
                className="border rounded px-2 py-1 text-sm"
              >
                {[1, 2, 3, 5].map(n => (
                  <option key={n} value={n}>每题 {n} 道</option>
                ))}
              </select>
              <select
                value={targetType}
                onChange={e => setTargetType(e.target.value)}
                className="border rounded px-2 py-1 text-sm"
              >
                <option value="same">相同题型</option>
                <option value="choice">选择题</option>
                <option value="blank">填空题</option>
              </select>
              <select
                value={difficulty}
                onChange={e => setDifficulty(e.target.value)}
                className="border rounded px-2 py-1 text-sm"
              >
                <option value="same">相同难度</option>
                <option value="easier">更简单</option>
                <option value="harder">更困难</option>
              </select>
              <button
                onClick={onGenerate}
                disabled={actionLoading || selectedImported.size === 0}
                className="px-4 py-1.5 bg-ai text-white text-sm rounded-lg hover:opacity-90 disabled:opacity-50 transition-colors"
              >
                生成同类题 ({selectedImported.size})
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {data.imported_questions.map(q => (
          <ImportedQuestionCard
            key={q.id}
            q={q}
            imagesDir={data.images_dir}
            isEditing={editingId === q.id && editingType === 'imported'}
            selected={selectedImported.has(q.id)}
            editForm={editForm}
            setEditForm={setEditForm}
            onToggleSelect={onToggleSelect}
            onStartEdit={onStartEdit}
            onDelete={onDelete}
            onSaveEdit={onSaveEdit}
            onCancelEdit={onCancelEdit}
          />
        ))}
      </div>
    </div>
  )
}

interface GeneratedSectionProps {
  data: ExamImportData
  actionLoading: boolean
  selectedGenerated: Set<number>
  editingId: number | null
  editingType: 'imported' | 'generated' | null
  editForm: Record<string, string>
  setEditForm: (form: Record<string, string>) => void
  onToggleSelectAll: () => void
  onSaveToBank: () => void
  onOpenCreateHw: () => void
  onOpenAddHw: () => void
  onToggleSelect: (id: number, checked: boolean) => void
  onStartEdit: (q: GeneratedQuestion) => void
  onDelete: (id: number) => void
  onSaveEdit: () => void
  onCancelEdit: () => void
}

export function GeneratedQuestionsSection({
  data,
  actionLoading,
  selectedGenerated,
  editingId,
  editingType,
  editForm,
  setEditForm,
  onToggleSelectAll,
  onSaveToBank,
  onOpenCreateHw,
  onOpenAddHw,
  onToggleSelect,
  onStartEdit,
  onDelete,
  onSaveEdit,
  onCancelEdit,
}: GeneratedSectionProps) {
  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold">
          生成的同类题
          <span className="text-sm font-normal text-n-500 ml-2">
            共 {data.generated_questions.length} 题
          </span>
        </h2>
        <div className="flex items-center gap-3">
          <button onClick={onToggleSelectAll} className="text-sm text-teacher-fg hover:underline">
            {(() => {
              const selectable = data.generated_questions.filter(q => q.status === 'draft')
              return selectedGenerated.size === selectable.length && selectable.length > 0 ? '取消全选' : '全选'
            })()}
          </button>
          <button
            onClick={onSaveToBank}
            disabled={actionLoading || selectedGenerated.size === 0}
            className="px-3 py-1.5 bg-success text-white text-sm rounded-lg hover:opacity-90 disabled:opacity-50 transition-colors"
          >
            保存到题库 ({selectedGenerated.size})
          </button>
          <button
            onClick={onOpenCreateHw}
            disabled={selectedGenerated.size === 0}
            className="px-3 py-1.5 bg-teacher text-white text-sm rounded-lg hover:bg-teacher-fg disabled:opacity-50 transition-colors"
          >
            创建新作业 ({selectedGenerated.size})
          </button>
          <button
            onClick={onOpenAddHw}
            disabled={selectedGenerated.size === 0}
            className="px-3 py-1.5 bg-warning text-white text-sm rounded-lg hover:opacity-90 disabled:opacity-50 transition-colors"
          >
            加入已有作业 ({selectedGenerated.size})
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {data.generated_questions.map(q => (
          <GeneratedQuestionCard
            key={q.id}
            q={q}
            isEditing={editingId === q.id && editingType === 'generated'}
            selected={selectedGenerated.has(q.id)}
            editForm={editForm}
            setEditForm={setEditForm}
            onToggleSelect={onToggleSelect}
            onStartEdit={onStartEdit}
            onDelete={onDelete}
            onSaveEdit={onSaveEdit}
            onCancelEdit={onCancelEdit}
          />
        ))}
      </div>
    </div>
  )
}
