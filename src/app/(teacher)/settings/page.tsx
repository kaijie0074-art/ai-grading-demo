'use client'

import { useState, useEffect } from 'react'
import { Archive, RotateCcw, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react'
import { useApi } from '@/hooks/useApi'
import { apiGet, apiSend, errorMessage } from '@/lib/api-client'
import { useConfirm } from '@/components/ui'

interface ClassItem {
  id: number
  name: string
  subject: string
  grade: string
  description: string
  archived: number
  student_count: number
  question_count: number
  created_at: string
}

interface CountPair {
  active: number
  archived: number
}

interface ArchiveSummary {
  summary: {
    classes: CountPair
    students: CountPair
    objective_homeworks: CountPair
    parent_reports: CountPair
    class_teaching_reports: CountPair
    follow_up_tasks: CountPair
    questions: CountPair
    exam_imports: CountPair
  }
  questionsByGrade: Array<{ grade: string; active: number; archived: number }>
}

const ENTITY_LABEL: Record<string, string> = {
  classes: '班级',
  students: '学生',
  objective_homeworks: '客观题作业',
  parent_reports: '家长周报',
  class_teaching_reports: '教学报告',
  follow_up_tasks: '跟进任务',
  questions: '题库',
  exam_imports: '试卷导入',
}

interface MeResponse {
  user?: { is_admin?: boolean } | null
}

export default function SettingsPage() {
  const confirm = useConfirm()
  const [selectedClassIds, setSelectedClassIds] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null)
  const [selectedGrades, setSelectedGrades] = useState<Set<string>>(new Set())

  const showToast = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg })
    setTimeout(() => setToast(null), 3500)
  }

  // 先校验是否 admin，再决定是否加载数据
  const { data: me, loading: meLoading, error: meError } = useApi<MeResponse>('/api/auth/me')
  // admin 权限校验：未确认前不渲染敏感内容
  const isAdmin: boolean | null = meLoading ? null : meError ? false : Boolean(me?.user?.is_admin)

  // 仅 admin 才加载数据；include_archived=1 显示所有班级，让老师勾选活跃班级
  const { data: classesData, loading: classesLoading, refetch: refetchClasses } =
    useApi<ClassItem[]>(isAdmin ? '/api/classes?include_archived=1' : null)
  const { data: summary = null, loading: summaryLoading, refetch: refetchSummary } =
    useApi<ArchiveSummary>(isAdmin ? '/api/admin/archive/summary' : null)
  // item 19: 通知渠道发送记录
  const { data: deliveriesData } = useApi<{
    deliveries: { id: number; channel: string; recipient: string; subject: string; status: string; error: string; created_at: string }[]
    stats: { status: string; count: number }[]
  }>(isAdmin ? '/api/admin/notification-deliveries' : null)
  const allClasses = classesData ?? []

  const loading = meLoading || (isAdmin === true && (classesLoading || summaryLoading))

  // 每次班级数据（重新）加载后，默认勾选所有 archived=0 的班级（即当前活跃的）
  useEffect(() => {
    if (!classesData) return
    setSelectedClassIds(new Set(classesData.filter(c => c.archived === 0).map(c => c.id)))
  }, [classesData])

  const fetchAll = () => {
    refetchClasses()
    refetchSummary()
  }

  const toggleClass = (id: number) => {
    setSelectedClassIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleApplyActiveClasses = async () => {
    if (busy) return
    if (!(await confirm({
      message: `将「勾选的 ${selectedClassIds.size} 个班级」设为活跃，其余 ${allClasses.length - selectedClassIds.size} 个班级及其关联数据将被归档（不会删除）。确定吗？`,
      danger: true,
    }))) return
    setBusy(true)
    try {
      const data = await apiSend<{
        stats: {
          classes_archived: number
          students_archived: number
          objective_homeworks_archived: number
          parent_reports_archived: number
        }
      }>('/api/admin/archive/by-active-class', 'POST', { activeClassIds: Array.from(selectedClassIds) })
      const s = data.stats
      showToast(
        'ok',
        `归档完成：班级 ${s.classes_archived}，学生 ${s.students_archived}，作业 ${s.objective_homeworks_archived}，周报 ${s.parent_reports_archived}`
      )
      fetchAll()
    } catch (e) {
      showToast('err', errorMessage(e, '操作失败'))
    } finally {
      setBusy(false)
    }
  }

  const toggleGrade = (g: string) => {
    setSelectedGrades(prev => {
      const next = new Set(prev)
      if (next.has(g)) next.delete(g)
      else next.add(g)
      return next
    })
  }

  const handleArchiveGrades = async (mode: 'archive' | 'restore') => {
    if (busy) return
    if (selectedGrades.size === 0) {
      showToast('err', '请至少选择一个年级')
      return
    }
    const label = mode === 'archive' ? '归档' : '恢复'
    if (!(await confirm({
      message: `确定${label}选中年级（${Array.from(selectedGrades).join('、')}）下的所有题目吗？`,
      danger: mode === 'archive',
    }))) return
    setBusy(true)
    try {
      const data = await apiSend<{ affected: number }>(
        '/api/admin/archive/questions-by-grade',
        'POST',
        { grades: Array.from(selectedGrades), mode },
      )
      showToast('ok', `${label}完成，影响 ${data.affected} 道题`)
      setSelectedGrades(new Set())
      fetchAll()
    } catch (e) {
      showToast('err', errorMessage(e, '操作失败'))
    } finally {
      setBusy(false)
    }
  }

  const handleRestoreEntity = async (entity: string) => {
    if (busy) return
    const entityMap: Record<string, { listUrl: string; entityKey: string }> = {
      classes: { listUrl: '/api/classes?include_archived=1', entityKey: 'class' },
      students: { listUrl: '/api/students?include_archived=1', entityKey: 'student' },
      objective_homeworks: { listUrl: '/api/objective-homeworks?include_archived=1', entityKey: 'homework' },
      parent_reports: { listUrl: '/api/parent-reports?include_archived=1', entityKey: 'report' },
      class_teaching_reports: { listUrl: '/api/class-teaching-reports?include_archived=1', entityKey: 'class_teaching_report' },
      follow_up_tasks: { listUrl: '/api/follow-up-tasks?include_archived=1', entityKey: 'follow_up_task' },
      questions: { listUrl: '/api/questions?include_archived=1', entityKey: 'question' },
      exam_imports: { listUrl: '/api/exam-imports?include_archived=1', entityKey: 'exam_import' },
    }
    const conf = entityMap[entity]
    if (!conf) return
    if (!(await confirm({ message: `确定恢复全部已归档的「${ENTITY_LABEL[entity]}」吗？` }))) return
    setBusy(true)
    try {
      const rows = await apiGet<unknown>(conf.listUrl)
      // 兼容 follow-up-tasks 返回结构 { tasks, counts }
      const items: Array<{ id: number; archived: number }> = Array.isArray(rows)
        ? rows
        : ((rows as { tasks?: Array<{ id: number; archived: number }> })?.tasks || [])
      const ids = items.filter(r => r.archived === 1).map(r => r.id)
      if (ids.length === 0) {
        showToast('ok', '没有需要恢复的数据')
        setBusy(false)
        return
      }
      const data = await apiSend<{ affected: number }>('/api/admin/archive', 'POST', {
        entity: conf.entityKey,
        ids,
        mode: 'restore',
      })
      showToast('ok', `已恢复 ${data.affected} 条「${ENTITY_LABEL[entity]}」数据`)
      fetchAll()
    } catch (e) {
      showToast('err', errorMessage(e, '操作失败'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-n-500 text-sm">
        <Loader2 size={16} className="animate-spin mr-2" />
        加载中...
      </div>
    )
  }

  if (isAdmin === false) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-[20px] font-semibold text-n-900">数据管理</h1>
          <p className="text-[13px] text-n-500 mt-1">系统数据归档与维护工具</p>
        </div>
        <div className="bg-white border border-n-200 rounded-lg p-8 text-center">
          <AlertCircle size={28} className="mx-auto text-n-400 mb-3" />
          <div className="text-[14px] font-medium text-n-900">仅管理员可访问此页面</div>
          <p className="text-[12.5px] text-n-500 mt-1">如需归档历史数据或修复题目占位符，请联系系统管理员。</p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[20px] font-semibold text-n-900">数据管理</h1>
        <p className="text-[13px] text-n-500 mt-1">
          通过"归档"机制隔离历史/测试数据。归档不删除数据，随时可恢复。
        </p>
      </div>

      {toast && (
        <div
          className={`rounded border px-4 py-2.5 text-[13px] flex items-center gap-2 ${
            toast.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {toast.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          {toast.msg}
        </div>
      )}

      {/* ① 活跃班级选择 */}
      <section className="bg-white border border-n-200 rounded-lg p-5">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-[15px] font-semibold text-n-900">① 选择活跃班级</h2>
            <p className="text-[12.5px] text-n-500 mt-0.5">
              勾选当前学期实际使用的班级。其余班级及其学生/作业/周报/任务/试卷导入将被归档。
            </p>
          </div>
          <button
            onClick={handleApplyActiveClasses}
            disabled={busy}
            className="px-4 h-8 bg-teacher text-white rounded text-[13px] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
          >
            {busy && <Loader2 size={13} className="animate-spin" />}
            应用
          </button>
        </div>

        {allClasses.length === 0 ? (
          <div className="text-[13px] text-n-500 py-6 text-center">暂无班级</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mt-3">
            {allClasses.map(c => (
              <label
                key={c.id}
                className={`flex items-start gap-3 px-3 py-2.5 rounded border cursor-pointer transition ${
                  selectedClassIds.has(c.id)
                    ? 'border-teacher bg-teacher-soft/40'
                    : 'border-n-200 bg-n-50/30 hover:bg-n-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedClassIds.has(c.id)}
                  onChange={() => toggleClass(c.id)}
                  className="mt-0.5"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-medium text-n-900">{c.name}</span>
                    {c.archived === 1 && (
                      <span className="px-1.5 py-0.5 rounded bg-n-100 text-n-500 text-[11px]">已归档</span>
                    )}
                  </div>
                  <div className="text-[11.5px] text-n-500 mt-0.5">
                    {c.grade || '-'} · {c.subject || '-'} · {c.student_count} 学生 · {c.question_count} 题
                  </div>
                </div>
              </label>
            ))}
          </div>
        )}
      </section>

      {/* ② 已归档数据概览 */}
      <section className="bg-white border border-n-200 rounded-lg p-5">
        <h2 className="text-[15px] font-semibold text-n-900 mb-3">② 已归档数据概览</h2>
        {summary && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Object.entries(summary.summary).map(([key, c]) => (
              <div
                key={key}
                className="border border-n-200 rounded p-3 bg-n-50/30"
              >
                <div className="text-[12px] text-n-500">{ENTITY_LABEL[key]}</div>
                <div className="text-[18px] font-semibold text-n-900 mt-0.5">
                  {c.archived}
                  <span className="text-[12px] text-n-400 font-normal ml-1">/ {c.active + c.archived}</span>
                </div>
                <div className="flex items-center justify-between mt-2">
                  <span className="text-[11px] text-n-500">已归档 / 总数</span>
                  {c.archived > 0 && (
                    <button
                      onClick={() => handleRestoreEntity(key)}
                      disabled={busy}
                      className="text-[11.5px] text-teacher hover:underline disabled:opacity-50 flex items-center gap-0.5"
                    >
                      <RotateCcw size={11} />
                      全部恢复
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ③ 批量归档预设：按年级归档题库 */}
      <section className="bg-white border border-n-200 rounded-lg p-5">
        <h2 className="text-[15px] font-semibold text-n-900">③ 按年级归档题库</h2>
        <p className="text-[12.5px] text-n-500 mt-0.5 mb-3">
          题库可跨班复用，不会被"活跃班级"自动归档。如需隔离高中/低年级题目，请在此勾选目标年级。
        </p>

        {summary && summary.questionsByGrade.length > 0 ? (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {summary.questionsByGrade.map(g => (
                <label
                  key={g.grade}
                  className={`flex items-center gap-2 px-3 py-2 rounded border cursor-pointer text-[13px] ${
                    selectedGrades.has(g.grade)
                      ? 'border-teacher bg-teacher-soft/40'
                      : 'border-n-200 bg-n-50/30 hover:bg-n-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={selectedGrades.has(g.grade)}
                    onChange={() => toggleGrade(g.grade)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-n-900">{g.grade}</div>
                    <div className="text-[11px] text-n-500">
                      活跃 {g.active} · 已归档 {g.archived}
                    </div>
                  </div>
                </label>
              ))}
            </div>

            <div className="flex gap-2 mt-3">
              <button
                onClick={() => handleArchiveGrades('archive')}
                disabled={busy || selectedGrades.size === 0}
                className="px-3 h-8 bg-n-900 text-white rounded text-[13px] hover:opacity-90 disabled:opacity-50 flex items-center gap-1.5"
              >
                <Archive size={13} />
                归档选中年级
              </button>
              <button
                onClick={() => handleArchiveGrades('restore')}
                disabled={busy || selectedGrades.size === 0}
                className="px-3 h-8 border border-n-300 text-n-700 rounded text-[13px] hover:bg-n-50 disabled:opacity-50 flex items-center gap-1.5"
              >
                <RotateCcw size={13} />
                恢复选中年级
              </button>
            </div>
          </>
        ) : (
          <div className="text-[13px] text-n-500 py-3">题库暂无年级数据</div>
        )}
      </section>

      {/* ④ 历史题目占位符修复 */}
      <section className="bg-white border border-n-200 rounded-lg p-5">
        <h2 className="text-[15px] font-semibold text-n-900">④ 修复历史题目占位符</h2>
        <p className="text-[12.5px] text-n-500 mt-0.5 mb-3">
          早期版本的 AI 解析有时会把 [图片N] 占位符吃掉，导致学生答题时看不到图。
          点击下方按钮扫描所有已导入题目（imported_questions），若 source_text 含 [图片N] 而题干不含，自动补回。
          幂等：可以重复点击。
        </p>
        <button
          onClick={async () => {
            setBusy(true)
            try {
              const data = await apiSend<{ imported_scanned: number; imported_repaired: number }>(
                '/api/admin/repair-questions',
                'POST',
              )
              showToast('ok', `修复完成：扫描 ${data.imported_scanned} 题，修复 ${data.imported_repaired} 题`)
            } catch (e) {
              showToast('err', errorMessage(e, '修复失败'))
            } finally {
              setBusy(false)
            }
          }}
          disabled={busy}
          className="px-3 h-8 bg-n-900 text-white rounded text-[13px] hover:opacity-90 disabled:opacity-50"
        >
          {busy ? '修复中...' : '修复历史题目占位符'}
        </button>
      </section>

      {/* item 19: 通知渠道发送记录 */}
      <section className="bg-white border border-n-200 rounded-lg p-5">
        <h2 className="text-[15px] font-semibold text-n-900">⑤ 通知发送记录</h2>
        <p className="text-[12.5px] text-n-500 mt-0.5 mb-3">
          家长通知统一走渠道抽象层（<code className="px-1 rounded bg-n-100">src/lib/notify.ts</code>）。
          邮件已接入 Resend；微信 / 短信为接入点占位，发送时记为 <span className="text-n-600">skipped</span>，对接服务商 SDK 后即可启用。
        </p>
        {deliveriesData && deliveriesData.stats.length > 0 ? (
          <div className="flex flex-wrap gap-2 mb-3">
            {deliveriesData.stats.map(s => (
              <span
                key={s.status}
                className={`text-[12px] px-2.5 py-1 rounded-full ${
                  s.status === 'sent'
                    ? 'bg-success-soft text-success'
                    : s.status === 'failed'
                      ? 'bg-danger-soft text-danger'
                      : 'bg-n-100 text-n-600'
                }`}
              >
                {s.status === 'sent' ? '成功' : s.status === 'failed' ? '失败' : '跳过'}{' '}
                <span className="font-mono tabular font-semibold">{s.count}</span>
              </span>
            ))}
          </div>
        ) : null}
        {!deliveriesData || deliveriesData.deliveries.length === 0 ? (
          <p className="text-[12.5px] text-n-400 py-2">暂无通知发送记录</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead className="bg-n-50 text-n-500">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">渠道</th>
                  <th className="px-3 py-2 text-left font-medium">收件人</th>
                  <th className="px-3 py-2 text-left font-medium">主题</th>
                  <th className="px-3 py-2 text-center font-medium">状态</th>
                  <th className="px-3 py-2 text-left font-medium">时间</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-n-150">
                {deliveriesData.deliveries.map(d => (
                  <tr key={d.id} className="hover:bg-n-50">
                    <td className="px-3 py-2 text-n-700">
                      {d.channel === 'email' ? '邮件' : d.channel === 'wechat' ? '微信' : d.channel === 'sms' ? '短信' : d.channel}
                    </td>
                    <td className="px-3 py-2 text-n-600 truncate max-w-[160px]">{d.recipient}</td>
                    <td className="px-3 py-2 text-n-600 truncate max-w-[200px]">{d.subject}</td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] ${
                          d.status === 'sent'
                            ? 'bg-success-soft text-success'
                            : d.status === 'failed'
                              ? 'bg-danger-soft text-danger'
                              : 'bg-n-100 text-n-600'
                        }`}
                        title={d.error || ''}
                      >
                        {d.status === 'sent' ? '成功' : d.status === 'failed' ? '失败' : '跳过'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-n-500 font-mono tabular">
                      {d.created_at.replace('T', ' ').slice(5, 16)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="text-[11.5px] text-n-400 px-1">
        提示：归档不会删除任何数据，所有列表 API 都支持 <code className="px-1 rounded bg-n-100">?include_archived=1</code> 查看归档项。
      </div>
    </div>
  )
}
