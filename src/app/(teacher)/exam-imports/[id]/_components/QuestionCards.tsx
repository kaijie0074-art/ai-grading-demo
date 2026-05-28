'use client'

/**
 * 导入题 / 生成题的题目卡片：纯展示型组件，state 与回调由 page.tsx 通过 props 传入。
 * 编辑态表单内联在卡片内，由 editForm / setEditForm 受控。
 */

import {
  ImportedQuestion,
  GeneratedQuestion,
  DIFFICULTY_MAP,
  TYPE_MAP,
  STATUS_MAP,
  extractQuestionImages,
  renderTextWithFormula,
  renderOptions,
} from './shared'

interface ImportedQuestionCardProps {
  q: ImportedQuestion
  imagesDir: string | undefined
  isEditing: boolean
  selected: boolean
  editForm: Record<string, string>
  setEditForm: (form: Record<string, string>) => void
  onToggleSelect: (id: number, checked: boolean) => void
  onStartEdit: (q: ImportedQuestion) => void
  onDelete: (id: number) => void
  onSaveEdit: () => void
  onCancelEdit: () => void
}

export function ImportedQuestionCard({
  q,
  imagesDir,
  isEditing,
  selected,
  editForm,
  setEditForm,
  onToggleSelect,
  onStartEdit,
  onDelete,
  onSaveEdit,
  onCancelEdit,
}: ImportedQuestionCardProps) {
  return (
    <div className="bg-white border rounded-xl p-4">
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={e => onToggleSelect(q.id, e.target.checked)}
          className="mt-1"
        />
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs px-1.5 py-0.5 rounded bg-info-soft text-info font-medium">
              {TYPE_MAP[q.question_type] || q.question_type}
            </span>
            <span className="text-xs px-1.5 py-0.5 rounded bg-n-100 text-n-600">
              {DIFFICULTY_MAP[q.difficulty] || q.difficulty}
            </span>
            {q.knowledge_point && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-success-soft text-success">
                {q.knowledge_point}
              </span>
            )}
            {q.teacher_edited === 1 && (
              <span className="text-xs text-warning">已编辑</span>
            )}
            {(/\[图片\d+\]/.test(q.source_text || '') || /如图|见图|图示|图中/.test(q.question_text)) && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-warning-soft text-warning">含图片</span>
            )}
            <span className="text-xs text-n-400">#{q.order_index}</span>
          </div>

          {isEditing ? (
            <div className="space-y-2 mt-2">
              <div>
                <label className="text-xs text-n-500">题型</label>
                <select
                  value={editForm.question_type}
                  onChange={e => setEditForm({ ...editForm, question_type: e.target.value })}
                  className="w-full border rounded px-2 py-1 text-sm"
                >
                  <option value="choice">选择题</option>
                  <option value="blank">填空题</option>
                  <option value="unknown">未知</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-n-500">题干</label>
                <textarea
                  value={editForm.question_text}
                  onChange={e => setEditForm({ ...editForm, question_text: e.target.value })}
                  rows={3}
                  className="w-full border rounded px-2 py-1 text-sm"
                />
              </div>
              {editForm.question_type === 'choice' && (
                <div>
                  <label className="text-xs text-n-500">选项 (JSON)</label>
                  <textarea
                    value={editForm.options}
                    onChange={e => setEditForm({ ...editForm, options: e.target.value })}
                    rows={2}
                    className="w-full border rounded px-2 py-1 text-sm font-mono"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-n-500">标准答案</label>
                  <input
                    value={editForm.standard_answer}
                    onChange={e => setEditForm({ ...editForm, standard_answer: e.target.value })}
                    className="w-full border rounded px-2 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-n-500">知识点</label>
                  <input
                    value={editForm.knowledge_point}
                    onChange={e => setEditForm({ ...editForm, knowledge_point: e.target.value })}
                    className="w-full border rounded px-2 py-1 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-n-500">解析</label>
                <textarea
                  value={editForm.explanation}
                  onChange={e => setEditForm({ ...editForm, explanation: e.target.value })}
                  rows={2}
                  className="w-full border rounded px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-n-500">难度</label>
                <select
                  value={editForm.difficulty}
                  onChange={e => setEditForm({ ...editForm, difficulty: e.target.value })}
                  className="border rounded px-2 py-1 text-sm"
                >
                  <option value="basic">基础</option>
                  <option value="medium">中等</option>
                  <option value="hard">困难</option>
                </select>
              </div>
              <div className="flex gap-2">
                <button onClick={onSaveEdit} className="px-3 py-1 bg-teacher text-white text-sm rounded hover:bg-teacher-fg">保存</button>
                <button onClick={onCancelEdit} className="px-3 py-1 border text-sm rounded hover:bg-n-50">取消</button>
              </div>
            </div>
          ) : (
            <>
              <div className="text-sm text-n-800 mt-1">{renderTextWithFormula(q.question_text)}</div>
              {q.question_type === 'choice' && renderOptions(q.options)}
              {(() => {
                const imgs = extractQuestionImages(imagesDir, q.source_text || '', q.question_text || '')
                return imgs.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {imgs.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt={`题目图片${i + 1}`}
                        className="max-w-xs max-h-48 rounded border border-n-200 object-contain"
                        onLoad={e => {
                          const img = e.target as HTMLImageElement
                          if (img.naturalWidth < 50 || img.naturalHeight < 50) img.style.display = 'none'
                        }}
                        onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
                      />
                    ))}
                  </div>
                ) : null
              })()}
              {q.standard_answer && (
                <div className="text-sm mt-1">
                  <span className="text-n-500">答案：</span>
                  <span className="font-medium text-success">{q.standard_answer}</span>
                </div>
              )}
              {q.explanation && (
                <div className="text-xs text-n-500 mt-1">解析：{q.explanation}</div>
              )}
            </>
          )}
        </div>
        {!isEditing && (
          <div className="flex gap-1">
            <button onClick={() => onStartEdit(q)} className="text-xs text-teacher-fg hover:underline">编辑</button>
            <button onClick={() => onDelete(q.id)} className="text-xs text-danger hover:underline">删除</button>
          </div>
        )}
      </div>
    </div>
  )
}

interface GeneratedQuestionCardProps {
  q: GeneratedQuestion
  isEditing: boolean
  selected: boolean
  editForm: Record<string, string>
  setEditForm: (form: Record<string, string>) => void
  onToggleSelect: (id: number, checked: boolean) => void
  onStartEdit: (q: GeneratedQuestion) => void
  onDelete: (id: number) => void
  onSaveEdit: () => void
  onCancelEdit: () => void
}

export function GeneratedQuestionCard({
  q,
  isEditing,
  selected,
  editForm,
  setEditForm,
  onToggleSelect,
  onStartEdit,
  onDelete,
  onSaveEdit,
  onCancelEdit,
}: GeneratedQuestionCardProps) {
  const canSelect = q.status === 'draft'
  return (
    <div className={`bg-white border rounded-xl p-4 ${q.status !== 'draft' ? 'opacity-60' : ''}`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          disabled={!canSelect}
          onChange={e => onToggleSelect(q.id, e.target.checked)}
          className="mt-1"
        />
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs px-1.5 py-0.5 rounded bg-info-soft text-info font-medium">
              {TYPE_MAP[q.question_type] || q.question_type}
            </span>
            <span className="text-xs px-1.5 py-0.5 rounded bg-n-100 text-n-600">
              {DIFFICULTY_MAP[q.difficulty] || q.difficulty}
            </span>
            {q.knowledge_point && (
              <span className="text-xs px-1.5 py-0.5 rounded bg-success-soft text-success">
                {q.knowledge_point}
              </span>
            )}
            <span className="text-xs px-1.5 py-0.5 rounded bg-ai-soft text-ai-fg">
              {STATUS_MAP[q.status] || q.status}
            </span>
          </div>

          {q.source_question_text && (
            <div className="text-xs text-n-400 mb-1">
              原题：{q.source_question_text.substring(0, 60)}...
            </div>
          )}

          {isEditing ? (
            <div className="space-y-2 mt-2">
              <div>
                <label className="text-xs text-n-500">题型</label>
                <select
                  value={editForm.question_type}
                  onChange={e => setEditForm({ ...editForm, question_type: e.target.value })}
                  className="w-full border rounded px-2 py-1 text-sm"
                >
                  <option value="choice">选择题</option>
                  <option value="blank">填空题</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-n-500">题干</label>
                <textarea
                  value={editForm.question_text}
                  onChange={e => setEditForm({ ...editForm, question_text: e.target.value })}
                  rows={3}
                  className="w-full border rounded px-2 py-1 text-sm"
                />
              </div>
              {editForm.question_type === 'choice' && (
                <div>
                  <label className="text-xs text-n-500">选项 (JSON)</label>
                  <textarea
                    value={editForm.options}
                    onChange={e => setEditForm({ ...editForm, options: e.target.value })}
                    rows={2}
                    className="w-full border rounded px-2 py-1 text-sm font-mono"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-n-500">标准答案</label>
                  <input
                    value={editForm.standard_answer}
                    onChange={e => setEditForm({ ...editForm, standard_answer: e.target.value })}
                    className="w-full border rounded px-2 py-1 text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-n-500">知识点</label>
                  <input
                    value={editForm.knowledge_point}
                    onChange={e => setEditForm({ ...editForm, knowledge_point: e.target.value })}
                    className="w-full border rounded px-2 py-1 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-n-500">解析</label>
                <textarea
                  value={editForm.explanation}
                  onChange={e => setEditForm({ ...editForm, explanation: e.target.value })}
                  rows={2}
                  className="w-full border rounded px-2 py-1 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-n-500">相似点说明</label>
                <input
                  value={editForm.similarity_note}
                  onChange={e => setEditForm({ ...editForm, similarity_note: e.target.value })}
                  className="w-full border rounded px-2 py-1 text-sm"
                />
              </div>
              <div className="flex gap-2">
                <button onClick={onSaveEdit} className="px-3 py-1 bg-teacher text-white text-sm rounded hover:bg-teacher-fg">保存</button>
                <button onClick={onCancelEdit} className="px-3 py-1 border text-sm rounded hover:bg-n-50">取消</button>
              </div>
            </div>
          ) : (
            <>
              <div className="text-sm text-n-800 mt-1">{renderTextWithFormula(q.question_text)}</div>
              {q.question_type === 'choice' && renderOptions(q.options)}
              {q.standard_answer && (
                <div className="text-sm mt-1">
                  <span className="text-n-500">答案：</span>
                  <span className="font-medium text-success">{q.standard_answer}</span>
                </div>
              )}
              {q.explanation && (
                <div className="text-xs text-n-500 mt-1">解析：{q.explanation}</div>
              )}
              {q.similarity_note && (
                <div className="text-xs text-ai-fg mt-1">相似点：{q.similarity_note}</div>
              )}
            </>
          )}
        </div>
        {!isEditing && q.status === 'draft' && (
          <div className="flex gap-1">
            <button onClick={() => onStartEdit(q)} className="text-xs text-teacher-fg hover:underline">编辑</button>
            <button onClick={() => onDelete(q.id)} className="text-xs text-danger hover:underline">删除</button>
          </div>
        )}
      </div>
    </div>
  )
}
