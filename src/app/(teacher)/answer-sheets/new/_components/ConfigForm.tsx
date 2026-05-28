'use client'

/**
 * 答题卡配置表单区块：基础信息、题型配置、学生信息区、标准答案、
 * 为班级生成专属卡、模板设置五张卡片。
 * 展示型组件，所有 state 与 handler 由父组件 page.tsx 持有并通过 props 注入。
 */

import { Plus, Trash2, Loader2, Users } from 'lucide-react'
import {
  type AnswerSheetConfig,
  type AnswerSheetQuestionType,
  type AnswerSheetQuestionGroup,
} from '@/lib/answer-sheet'
import { Card, Field, Checkbox, TYPE_OPTIONS, type ClassListItem, type StudentListItem } from './shared'
import { AnswerImportButton, StandardAnswersInput } from './StandardAnswers'

export function ConfigForm({
  cfg,
  setCfg,
  update,
  updateGroup,
  addGroup,
  removeGroup,
  onTypeChange,
  perStudent,
  setPerStudent,
  classes,
  selectedClassId,
  setSelectedClassId,
  classStudents,
  loadingStudents,
}: {
  cfg: AnswerSheetConfig
  setCfg: React.Dispatch<React.SetStateAction<AnswerSheetConfig>>
  update: <K extends keyof AnswerSheetConfig>(k: K, v: AnswerSheetConfig[K]) => void
  updateGroup: (idx: number, patch: Partial<AnswerSheetQuestionGroup>) => void
  addGroup: () => void
  removeGroup: (idx: number) => void
  onTypeChange: (idx: number, type: AnswerSheetQuestionType) => void
  perStudent: boolean
  setPerStudent: React.Dispatch<React.SetStateAction<boolean>>
  classes: ClassListItem[]
  selectedClassId: number | null
  setSelectedClassId: React.Dispatch<React.SetStateAction<number | null>>
  classStudents: StudentListItem[]
  loadingStudents: boolean
}) {
  return (
    <>
      <Card title="基础信息">
        <Field label="试卷名称 *">
          <input
            type="text"
            value={cfg.paper_name}
            onChange={e => update('paper_name', e.target.value)}
            placeholder="例如：初一数学周测03"
            className="w-full h-9 px-3 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="科目">
            <input
              type="text"
              value={cfg.subject || ''}
              onChange={e => update('subject', e.target.value)}
              placeholder="数学"
              className="w-full h-9 px-3 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
            />
          </Field>
          <Field label="年级">
            <input
              type="text"
              value={cfg.grade || ''}
              onChange={e => update('grade', e.target.value)}
              placeholder="八年级"
              className="w-full h-9 px-3 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
            />
          </Field>
        </div>
        <Field label="作业批次 / 考试时间">
          <input
            type="text"
            value={cfg.exam_batch || ''}
            onChange={e => update('exam_batch', e.target.value)}
            placeholder="2026 春 · 第 3 周"
            className="w-full h-9 px-3 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
          />
        </Field>
      </Card>

      <Card title="题型配置">
        <div className="space-y-3">
          {cfg.questions.map((g, i) => (
            <div key={i} className="border border-n-200 rounded p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11.5px] text-n-500">第 {i + 1} 组</span>
                {cfg.questions.length > 1 ? (
                  <button onClick={() => removeGroup(i)} className="text-n-400 hover:text-danger">
                    <Trash2 size={13} />
                  </button>
                ) : null}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Field label="题型">
                  <select
                    value={g.type}
                    onChange={e => onTypeChange(i, e.target.value as AnswerSheetQuestionType)}
                    className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
                  >
                    {TYPE_OPTIONS.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </Field>
                <Field label="起始题号">
                  <input
                    type="number"
                    min={1}
                    value={g.start_no}
                    onChange={e => updateGroup(i, { start_no: parseInt(e.target.value) || 0 })}
                    className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
                  />
                </Field>
                <Field label="结束题号">
                  <input
                    type="number"
                    min={1}
                    value={g.end_no}
                    onChange={e => updateGroup(i, { end_no: parseInt(e.target.value) || 0 })}
                    className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
                  />
                </Field>
              </div>
              {g.type === 'single_choice' || g.type === 'multi_choice' ? (
                <Field label="选项数（A-?）">
                  <select
                    value={g.options.length}
                    onChange={e => {
                      const n = parseInt(e.target.value)
                      const opts = ['A', 'B', 'C', 'D', 'E', 'F'].slice(0, n)
                      updateGroup(i, { options: opts })
                    }}
                    className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
                  >
                    {[3, 4, 5, 6].map(n => <option key={n} value={n}>{`${n} 个（A-${String.fromCharCode(64 + n)}）`}</option>)}
                  </select>
                </Field>
              ) : null}
              {g.type === 'fill_blank' ? (
                <Field label="作答区">
                  <div className="h-9 px-2 border border-n-100 rounded inline-flex items-center text-[12px] text-n-500">
                    横线写答区（每题一行）
                  </div>
                </Field>
              ) : null}
            </div>
          ))}
          <button
            onClick={addGroup}
            className="w-full h-9 rounded border border-dashed border-n-300 text-[13px] text-n-600 hover:border-teacher hover:text-teacher inline-flex items-center justify-center gap-1"
          >
            <Plus size={14} /> 添加题组
          </button>
        </div>
      </Card>

      <Card title="学生信息区">
        <div className="grid grid-cols-2 gap-2">
          <Checkbox label="姓名栏" checked={cfg.show_name} onChange={v => update('show_name', v)} />
          <Checkbox label="班级栏" checked={cfg.show_class} onChange={v => update('show_class', v)} />
          <Checkbox label="学号栏" checked={cfg.show_student_id} onChange={v => update('show_student_id', v)} />
          <Checkbox label="二维码（模板号）" checked={cfg.show_qr} onChange={v => update('show_qr', v)} />
        </div>
      </Card>

      <Card title="标准答案（可选，扫描批改用）">
        <p className="text-[12px] text-n-500 -mt-1 mb-2">填了答案后，上传学生答题卡照片可自动判分；不填则只识别学生作答不打分。</p>
        <AnswerImportButton cfg={cfg} setCfg={setCfg} />
        <StandardAnswersInput cfg={cfg} setCfg={setCfg} />
      </Card>

      <Card title="为班级生成专属卡（可选）">
        <div className="space-y-2">
          <label className="inline-flex items-center gap-2 text-[13px] text-n-700 cursor-pointer">
            <input
              type="checkbox"
              checked={perStudent}
              onChange={e => setPerStudent(e.target.checked)}
              className="w-4 h-4 accent-teacher"
            />
            为每位学生生成一张专属答题卡（姓名、班级、学号、专属二维码预填）
          </label>
          {perStudent && (
            <div className="pl-6 space-y-2 pt-1">
              <Field label="班级 *">
                <select
                  value={selectedClassId ?? ''}
                  onChange={e => setSelectedClassId(e.target.value ? parseInt(e.target.value) : null)}
                  className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
                >
                  <option value="">请选择班级</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </Field>
              {loadingStudents ? (
                <p className="text-[12px] text-n-500 inline-flex items-center gap-1">
                  <Loader2 size={12} className="animate-spin" /> 加载学生…
                </p>
              ) : selectedClassId ? (
                <p className="text-[12px] text-n-500 inline-flex items-center gap-1.5">
                  <Users size={12} /> 该班级 {classStudents.length} 位学生，将生成 {classStudents.length} 张答题卡（一页一位）
                </p>
              ) : null}
            </div>
          )}
        </div>
      </Card>

      <Card title="模板设置">
        <div className="grid grid-cols-2 gap-3 text-[12.5px]">
          <Field label="栏数">
            <select
              value={cfg.columns}
              onChange={e => update('columns', parseInt(e.target.value) as 1 | 2)}
              className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
            >
              <option value={1}>单列</option>
              <option value={2}>双列（推荐）</option>
            </select>
          </Field>
          <Field label="每 N 题一组">
            <input
              type="number"
              min={1}
              max={10}
              value={cfg.group_every}
              onChange={e => update('group_every', parseInt(e.target.value) || 5)}
              className="w-full h-9 px-2 rounded border border-n-200 text-[13px] focus:border-teacher outline-none"
            />
          </Field>
        </div>
        <p className="mt-2 text-[11.5px] text-n-500">纸张：A4 竖版（V1 固定）</p>
      </Card>
    </>
  )
}
