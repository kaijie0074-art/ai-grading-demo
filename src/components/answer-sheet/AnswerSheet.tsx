/**
 * 答题卡渲染组件（A4 竖版 / 单列或双列）
 *
 * 视觉规则（AI 友好）：
 * - 四角实心黑色定位方块 8x8mm，供识别时定位锚点
 * - 每题选项方框 6x6mm，足够大供学生打勾
 * - 黑白高对比、无底纹
 * - 每 5 题一小组（视觉留白）
 * - 二维码右上角 18x18mm
 *
 * 印刷：用浏览器自带打印 / 导出 PDF。CSS @media print 隐藏页面 chrome 只渲染答题卡。
 */
import {
  expandQuestions,
  type AnswerSheetConfig,
  type AnswerSheetQuestion,
  type AnswerSheetStudent,
} from '@/lib/answer-sheet'

interface AnswerSheetProps {
  config: AnswerSheetConfig
  templateId: string
  /** 通用卡 / 单页预览时传 string；多学生模式传 map：student_id → data URL */
  qrDataUrl?: string | null
  qrPerStudent?: Record<number, string>
}

const TYPE_LABEL: Record<string, string> = {
  single_choice: '单选题',
  multi_choice: '多选题',
  judge: '判断题',
  fill_blank: '填空题',
}

function CornerMarker({ pos }: { pos: 'tl' | 'tr' | 'bl' | 'br' }) {
  const cls = {
    tl: 'top-0 left-0',
    tr: 'top-0 right-0',
    bl: 'bottom-0 left-0',
    br: 'bottom-0 right-0',
  }[pos]
  return <div className={`absolute ${cls} w-[8mm] h-[8mm] bg-black sheet-marker`} />
}

function QuestionRow({ q }: { q: AnswerSheetQuestion }) {
  if (q.type === 'fill_blank') {
    // 填空题：题号 + 横线写答区（占整个 cell 宽度）
    return (
      <div className="flex items-end gap-[1.5mm] py-[1.5mm]">
        <span className="w-[8mm] text-right font-mono text-[10pt] font-medium leading-none shrink-0">
          {String(q.no).padStart(2, '0')}
        </span>
        <span
          className="flex-1 border-b border-black"
          style={{ height: '8mm' }}
        />
      </div>
    )
  }
  return (
    <div className="flex items-center gap-[1.5mm] py-[1mm]">
      <span className="w-[8mm] text-right font-mono text-[10pt] font-medium leading-none">
        {String(q.no).padStart(2, '0')}
      </span>
      <div className="flex items-center gap-[2mm]">
        {q.options.map((opt) => (
          <div key={opt} className="flex items-center gap-[1mm]">
            <div className="w-[6mm] h-[6mm] border-[1.2pt] border-black box-border" />
            <span className="text-[9pt] leading-none font-medium">{opt}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

function QuestionsColumn({ items, groupEvery }: { items: AnswerSheetQuestion[]; groupEvery: number }) {
  // 按 groupEvery 切组，组间多一点间距
  const groups: AnswerSheetQuestion[][] = []
  let acc: AnswerSheetQuestion[] = []
  for (const q of items) {
    acc.push(q)
    if (acc.length === groupEvery) { groups.push(acc); acc = [] }
  }
  if (acc.length) groups.push(acc)
  return (
    <div className="flex flex-col">
      {groups.map((g, gi) => (
        <div key={gi} className={gi > 0 ? 'mt-[3mm]' : ''}>
          {g.map((q) => <QuestionRow key={q.no} q={q} />)}
        </div>
      ))}
    </div>
  )
}

export default function AnswerSheet({ config, templateId, qrDataUrl, qrPerStudent }: AnswerSheetProps) {
  const students = config.students || []
  if (students.length === 0) {
    return <SinglePage config={config} templateId={templateId} qrDataUrl={qrDataUrl} student={null} />
  }
  return (
    <>
      {students.map((s, i) => (
        <div key={s.id} className={i > 0 ? 'sheet-page-break' : ''}>
          <SinglePage
            config={config}
            templateId={templateId}
            qrDataUrl={qrPerStudent?.[s.id] || qrDataUrl || null}
            student={s}
          />
        </div>
      ))}
    </>
  )
}

interface SinglePageProps {
  config: AnswerSheetConfig
  templateId: string
  qrDataUrl?: string | null
  student: AnswerSheetStudent | null
}

function SinglePage({ config, templateId, qrDataUrl, student }: SinglePageProps) {
  const questions = expandQuestions(config)
  const cols = config.columns
  const half = Math.ceil(questions.length / cols)
  const columns: AnswerSheetQuestion[][] = []
  for (let c = 0; c < cols; c++) {
    columns.push(questions.slice(c * half, (c + 1) * half))
  }
  const typeSummary = config.questions
    .map(g => `${TYPE_LABEL[g.type]}（第 ${g.start_no}-${g.end_no} 题）`)
    .join('；')

  return (
    <div
      className="answer-sheet relative bg-white text-black mx-auto"
      style={{
        width: '210mm',
        minHeight: '297mm',
        padding: '12mm 14mm',
        boxSizing: 'border-box',
      }}
    >
      <CornerMarker pos="tl" />
      <CornerMarker pos="tr" />
      <CornerMarker pos="bl" />
      <CornerMarker pos="br" />

      {/* 顶部标题 */}
      <div className="flex items-start justify-between gap-4 pl-[10mm] pr-[20mm]">
        <div className="flex-1 min-w-0">
          <h1 className="text-[18pt] font-bold leading-tight">{config.paper_name || '答题卡'}</h1>
          {(config.subject || config.grade || config.exam_batch) ? (
            <p className="mt-1 text-[10pt] text-black/80">
              {[config.subject, config.grade, config.exam_batch].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>
        {qrDataUrl ? (
          <div className="shrink-0 text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={qrDataUrl}
              alt="模板二维码"
              style={{ width: '18mm', height: '18mm' }}
            />
            <div className="text-[7pt] font-mono mt-[1mm] tracking-tight">
              {student ? `${templateId} · #${student.id}` : templateId}
            </div>
          </div>
        ) : null}
      </div>

      <div className="border-t-2 border-black mt-[3mm]" />

      {/* 学生信息区 */}
      {(config.show_name || config.show_class || config.show_student_id) && (
        <div className="mt-[4mm] pl-[10mm] pr-[10mm]">
          <div className="flex gap-[10mm] flex-wrap">
            {config.show_name ? (
              <InfoField label="姓 名" widthMm={55} value={student?.name} />
            ) : null}
            {config.show_class ? (
              <InfoField label="班 级" widthMm={45} value={student?.class_name || config.class_name} />
            ) : null}
            {config.show_student_id ? (
              <InfoField label="学 号" widthMm={45} value={student?.student_no || (student ? String(student.id) : '')} />
            ) : null}
          </div>
        </div>
      )}

      {/* 作答说明 */}
      <div className="mt-[4mm] pl-[10mm] pr-[10mm]">
        <div className="border border-black/80 p-[2.5mm]">
          <div className="text-[10pt] font-bold mb-[1mm]">作答说明</div>
          <ol className="text-[9pt] leading-snug space-y-[0.5mm] list-decimal pl-[5mm]">
            <li>使用黑色或蓝色签字笔，在选项方框内打"✓"。</li>
            <li>修改时整齐划掉错答，再在新选项打"✓"。</li>
            <li>保持答题卡平整，不要折叠或涂污，拍照时确保四角定位点清晰可见。</li>
            <li>本卷包含：{typeSummary || '——'}。</li>
          </ol>
        </div>
      </div>

      {/* 客观题作答区 */}
      <div className="mt-[5mm] pl-[10mm] pr-[10mm]">
        <div className="text-[10pt] font-bold mb-[2mm]">客观题作答区</div>
        <div
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gap: '6mm',
          }}
        >
          {columns.map((items, idx) => (
            <QuestionsColumn key={idx} items={items} groupEvery={config.group_every} />
          ))}
        </div>
      </div>

      {/* 底部 */}
      <div className="absolute left-[14mm] right-[14mm] bottom-[14mm] flex items-end justify-between gap-4 text-[8pt] text-black/70">
        <div className="flex-1">
          拍照提示：使整张答题卡居中，四角定位点完整入框，避免阴影。
        </div>
        <div className="font-mono">{templateId}{student ? ` · ${student.name}` : ''}</div>
      </div>
    </div>
  )
}

function InfoField({ label, widthMm, value }: { label: string; widthMm: number; value?: string }) {
  return (
    <div className="flex items-end gap-[2mm]" style={{ minWidth: `${widthMm}mm` }}>
      <span className="text-[10pt] font-medium whitespace-nowrap">{label}：</span>
      <span
        className="flex-1 border-b border-black relative inline-block"
        style={{ height: '6mm' }}
      >
        {value ? (
          <span className="absolute left-[2mm] bottom-[0.8mm] text-[10pt] font-medium">{value}</span>
        ) : null}
      </span>
    </div>
  )
}
