/**
 * Demo 版种子数据生成器。
 *
 * 用法：
 *   ts-node scripts/seed-demo.ts        # 增量幂等：缺什么补什么
 *   ts-node scripts/seed-demo.ts --reset  # 清空 demo_teacher 所有数据后重建
 *
 * 数据所有权：所有种子数据都属于 demo_teacher。reset cron 跑的就是这里的 --reset 路径。
 *
 * 严禁：真实姓名 / 真实手机号 / 真实邮箱。所有字符串都必须是显然虚构的演示数据。
 */

import Database from 'better-sqlite3'
import path from 'path'
import bcrypt from 'bcryptjs'

const dbPath = path.join(process.cwd(), 'data', 'app.db')
const db = new Database(dbPath)
db.pragma('foreign_keys = ON')

const DEMO_USERNAME = 'demo_teacher'
const RESET = process.argv.includes('--reset')

// ============== Step 1: demo_teacher 账号 ==============

function ensureDemoTeacher(): number {
  const row = db.prepare(`SELECT id FROM teachers WHERE username = ?`).get(DEMO_USERNAME) as { id: number } | undefined
  if (row) return row.id

  const pwd = bcrypt.hashSync(`demo-${Date.now()}-${Math.random()}`, 10)
  const r = db.prepare(`
    INSERT INTO teachers (username, password_hash, display_name, status, is_admin)
    VALUES (?, ?, ?, 'active', 0)
  `).run(DEMO_USERNAME, pwd, '演示账号')
  return Number(r.lastInsertRowid)
}

// ============== Step 2: 清理（仅 --reset 模式） ==============

function wipeDemo(teacherId: number) {
  // 按外键依赖顺序删
  console.log('  → 清理 answer_sheet_scans')
  db.prepare(`DELETE FROM answer_sheet_scans WHERE owner_teacher_id = ?`).run(teacherId)
  console.log('  → 清理 answer_sheets')
  db.prepare(`DELETE FROM answer_sheets WHERE owner_teacher_id = ?`).run(teacherId)

  console.log('  → 清理 objective_answers / submissions / questions / homeworks')
  db.prepare(`
    DELETE FROM objective_answers WHERE submission_id IN (
      SELECT id FROM objective_submissions WHERE homework_id IN (
        SELECT id FROM objective_homeworks WHERE owner_teacher_id = ?
      )
    )
  `).run(teacherId)
  db.prepare(`
    DELETE FROM objective_submissions WHERE homework_id IN (
      SELECT id FROM objective_homeworks WHERE owner_teacher_id = ?
    )
  `).run(teacherId)
  db.prepare(`
    DELETE FROM objective_questions WHERE homework_id IN (
      SELECT id FROM objective_homeworks WHERE owner_teacher_id = ?
    )
  `).run(teacherId)
  db.prepare(`DELETE FROM objective_homeworks WHERE owner_teacher_id = ?`).run(teacherId)

  console.log('  → 清理 lesson_preps')
  db.prepare(`DELETE FROM lesson_preps WHERE owner_teacher_id = ?`).run(teacherId)

  console.log('  → 清理 students / classes')
  // students 通过 class.owner 隔离
  db.prepare(`
    DELETE FROM students WHERE class_id IN (
      SELECT id FROM classes WHERE owner_teacher_id = ?
    )
  `).run(teacherId)
  db.prepare(`DELETE FROM classes WHERE owner_teacher_id = ?`).run(teacherId)
}

// ============== Step 3: 3 个班 ==============

interface DemoClass { id: number; name: string; subject: string; grade: string }

function seedClasses(teacherId: number): DemoClass[] {
  const spec = [
    { name: '初二(1)班', subject: '数学', grade: '八年级', description: '演示班 · 八年级数学 · 备课与作业批改示例' },
    { name: '初一(3)班', subject: '数学', grade: '七年级', description: '演示班 · 七年级数学 · 重点错题跟踪示例' },
    { name: '五年级思维班', subject: '数学', grade: '五年级', description: '演示班 · 小学五年级 · 答题卡扫描示例' },
  ]

  const out: DemoClass[] = []
  for (const c of spec) {
    const existing = db.prepare(`
      SELECT id FROM classes WHERE owner_teacher_id = ? AND name = ?
    `).get(teacherId, c.name) as { id: number } | undefined
    if (existing) {
      out.push({ id: existing.id, ...c })
      continue
    }
    const r = db.prepare(`
      INSERT INTO classes (name, subject, grade, description, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?)
    `).run(c.name, c.subject, c.grade, c.description, teacherId)
    out.push({ id: Number(r.lastInsertRowid), ...c })
  }
  return out
}

// ============== Step 4: 8 个学生 ==============

interface DemoStudent { id: number; name: string; class_id: number }

function seedStudents(classes: DemoClass[]): DemoStudent[] {
  const [c1, c2, c3] = classes
  const spec = [
    { name: '林小川', class_id: c1.id, pin: '111111' },
    { name: '周晓婷', class_id: c1.id, pin: '111112' },
    { name: '吴一鸣', class_id: c1.id, pin: '111113' },
    { name: '张乐瑶', class_id: c2.id, pin: '111114' },
    { name: '王亦凡', class_id: c2.id, pin: '111115' },
    { name: '陈思远', class_id: c2.id, pin: '111116' },
    { name: '李子悦', class_id: c3.id, pin: '111117' },
    { name: '孙梓晴', class_id: c3.id, pin: '111118' },
  ]
  const out: DemoStudent[] = []
  for (const s of spec) {
    const existing = db.prepare(`
      SELECT id FROM students WHERE class_id = ? AND name = ?
    `).get(s.class_id, s.name) as { id: number } | undefined
    if (existing) { out.push({ id: existing.id, name: s.name, class_id: s.class_id }); continue }
    // owner_teacher_id 跟随 class
    const cls = db.prepare(`SELECT owner_teacher_id FROM classes WHERE id = ?`).get(s.class_id) as { owner_teacher_id: number }
    const r = db.prepare(`
      INSERT INTO students (name, class_id, owner_teacher_id, login_pin)
      VALUES (?, ?, ?, ?)
    `).run(s.name, s.class_id, cls.owner_teacher_id, s.pin)
    out.push({ id: Number(r.lastInsertRowid), name: s.name, class_id: s.class_id })
  }
  return out
}

// ============== Step 5: 2 份预解析备课 ==============

function seedLessonPreps(teacherId: number, classes: DemoClass[]) {
  const [c1, c2] = classes

  // LP1: 八下几何模块（已 AI 解析完成，含 deep_analysis + similar_questions）
  const lp1Items = [
    {
      question_text: '1．如果一个n边形的内角和为1260°，那么n的值是（ ）\nA．7  B．8  C．9  D．10',
      knowledge_point: '多边形内角和公式',
      standard_answer: 'C',
      difficulty: 1,
      teaching_focus: '讲清 (n-2)×180° 公式及其逆向应用，会根据内角和求边数。',
      common_mistakes: ['公式记错为 (n-1)×180°', '求出 n-2 后忘记 +2'],
      suggested_approach: '先回顾公式由来：n 边形从一顶点引 n-3 条对角线，分成 n-2 个三角形。代入 1260=180(n-2) 解出 n=9。',
      is_key: true,
      deep_analysis: '一、命题意图\n直接考查内角和公式的逆向应用，是后续解决镶嵌、角度计算的基础。\n\n二、解题步骤\n第一步：写出公式 (n-2)×180°。\n第二步：代入 1260°，得 (n-2)×180 = 1260。\n第三步：两边除以 180 得 n-2 = 7，再加 2 得 n=9。\n\n三、变式\n已知正多边形内角 135°，求边数：先求每外角 45°，再用 360°÷45°=8。\n\n四、易错点\n学生常把 (n-2) 中的 -2 漏掉。讲清"-2 来自分割成的三角形个数"可以根治。',
      similar_questions: [
        { question_text: '一个多边形的内角和是 1440°，它是几边形？', options: ['A. 八边形', 'B. 九边形', 'C. 十边形', 'D. 十一边形'], standard_answer: 'C', explanation: '1440÷180=8，8+2=10，是十边形。', question_type: 'choice' },
        { question_text: '正多边形每个内角是 144°，它是几边形？', options: ['A. 八边形', 'B. 九边形', 'C. 十边形', 'D. 十二边形'], standard_answer: 'C', explanation: '外角 36°，360÷36=10。', question_type: 'choice' },
      ],
    },
    {
      question_text: '2．如图，在 △ABC 中，∠A=60°，∠B=80°，则 ∠C=___。',
      knowledge_point: '三角形内角和',
      standard_answer: '40°',
      difficulty: 1,
      teaching_focus: '三角形内角和 180° 的基本应用。',
      common_mistakes: ['计算粗心', '把 80° 当 ∠C 直接抄答案'],
      suggested_approach: '180-60-80=40。',
      is_key: false,
      deep_analysis: '基础题，落实"已知两角求第三角"的标准计算。可拓展到"已知外角与一内角求其它内角"的题型。',
      similar_questions: [
        { question_text: '△ABC 中，∠A=45°，∠B=75°，∠C=？', options: [], standard_answer: '60°', explanation: '180-45-75=60。', question_type: 'fill' },
      ],
    },
    {
      question_text: '3．平行四边形 ABCD 中，∠A=70°，则 ∠B=___，∠C=___。',
      knowledge_point: '平行四边形性质',
      standard_answer: '110°；70°',
      difficulty: 2,
      teaching_focus: '对角相等、邻角互补两条性质。',
      common_mistakes: ['把 ∠C 当成邻角写 110°', '把 ∠B 当成对角写 70°'],
      suggested_approach: '画图标角；邻角互补：∠B=180-70=110；对角相等：∠C=∠A=70。',
      is_key: true,
      deep_analysis: '一、命题意图\n核心考查平行四边形两条角性质：对角相等、邻角互补。\n\n二、易混点\n学生容易把"邻"和"对"搞混。可以让学生用记号标 A、B、C、D 四个顶点，再用箭头连"对角"，建立空间感。\n\n三、拓展\n菱形、矩形、正方形都继承平行四边形性质，可以串起来讲。',
      similar_questions: [
        { question_text: '平行四边形 ABCD 中，∠B=120°，则 ∠D 等于（ ）', options: ['A. 60°', 'B. 90°', 'C. 120°', 'D. 150°'], standard_answer: 'C', explanation: '对角相等，∠D=∠B=120°。', question_type: 'choice' },
      ],
    },
    {
      question_text: '4．菱形的两条对角线长分别为 6 和 8，求菱形的面积。',
      knowledge_point: '菱形面积公式',
      standard_answer: '24',
      difficulty: 2,
      teaching_focus: '菱形面积 = 对角线乘积的一半。',
      common_mistakes: ['用边长×高代入', '忘记除以 2'],
      suggested_approach: 'S = (d1 × d2) / 2 = (6×8)/2 = 24。',
      is_key: false,
      deep_analysis: '菱形面积有两种算法：底×高 和 对角线乘积一半。后者特别适合"已知两条对角线"的题，避免求高的麻烦。',
      similar_questions: [
        { question_text: '菱形对角线长分别为 5 和 12，求面积。', options: [], standard_answer: '30', explanation: '5×12/2=30。', question_type: 'fill' },
      ],
    },
    {
      question_text: '5．矩形 ABCD 中，AB=3，BC=4，求对角线 AC 的长。',
      knowledge_point: '矩形对角线 + 勾股定理',
      standard_answer: '5',
      difficulty: 1,
      teaching_focus: '矩形对角线相等，用勾股定理求长度。',
      common_mistakes: ['把 3 和 4 直接相加得 7', '记反勾股定理'],
      suggested_approach: 'AC² = 3² + 4² = 25，所以 AC = 5。',
      is_key: true,
      deep_analysis: '经典 3-4-5 直角三角形，落实勾股定理在矩形中的运用。可以引出"矩形对角线相等且互相平分"性质，为后续菱形/正方形铺垫。',
      similar_questions: [
        { question_text: '矩形 ABCD 中，AB=5，BC=12，对角线 AC=（ ）', options: ['A. 13', 'B. 14', 'C. 15', 'D. 17'], standard_answer: 'A', explanation: '√(25+144)=√169=13。', question_type: 'choice' },
      ],
    },
  ]

  const lp1Existing = db.prepare(`SELECT id FROM lesson_preps WHERE owner_teacher_id = ? AND paper_name = ?`).get(teacherId, '八下期中模拟·几何模块') as { id: number } | undefined
  if (!lp1Existing) {
    db.prepare(`
      INSERT INTO lesson_preps (paper_name, subject, grade, material_type, lesson_summary, items_json, class_id, class_name, teacher_notes, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      '八下期中模拟·几何模块',
      '数学',
      '八年级',
      'exam_paper',
      '本次几何模块共 5 题，主要考查多边形内角和、三角形/平行四边形/菱形/矩形的性质。建议讲解顺序：①→③→⑤（重点题）→②→④。整体难度适中，重点提示对角线公式与邻角/对角的区分。',
      JSON.stringify(lp1Items),
      c1.id,
      c1.name,
      '本班上周课堂练习中，多边形内角和题正确率仅 60%，这次复习要把公式推导讲透。',
      teacherId,
    )
  }

  // LP2: 七年级有理数运算专题
  const lp2Items = [
    {
      question_text: '1．计算：(-3) + (-5) + 8 = ___。',
      knowledge_point: '有理数加法',
      standard_answer: '0',
      difficulty: 1,
      teaching_focus: '同号相加取相同符号；异号相加取绝对值大的符号。',
      common_mistakes: ['符号搞错，得 16', '把负号当减号'],
      suggested_approach: '先把负数加在一起：-3+(-5)=-8；再加 8：-8+8=0。',
      is_key: true,
      deep_analysis: '本题是有理数加法的基础综合应用。讲解时强调"同号取符号"和"异号取大数符号"两条规则，多举例几组让学生熟练。',
      similar_questions: [
        { question_text: '(-7)+(-3)+10=', options: [], standard_answer: '0', explanation: '-10+10=0。', question_type: 'fill' },
      ],
    },
    {
      question_text: '2．化简：-(-(-5)) = ___。',
      knowledge_point: '相反数 / 多重符号',
      standard_answer: '-5',
      difficulty: 2,
      teaching_focus: '负号嵌套：奇数个负号结果为负，偶数个负号结果为正。',
      common_mistakes: ['没数清负号个数', '把结果当 5'],
      suggested_approach: '从里向外脱：-(-5)=5；再加一个负号：-5。',
      is_key: true,
      deep_analysis: '"-(-(-5))" 共 3 个负号 → 结果为负。课堂可让学生练习 -(-(-(-5))) 等变式，体会规律。',
      similar_questions: [
        { question_text: '-(-(-7))=', options: [], standard_answer: '-7', explanation: '3 个负号取负。', question_type: 'fill' },
      ],
    },
    {
      question_text: '3．计算：(-2)³ × (-3)² = ___。',
      knowledge_point: '有理数乘方',
      standard_answer: '-72',
      difficulty: 2,
      teaching_focus: '负数偶次幂为正、奇次幂为负；先算幂，再算乘。',
      common_mistakes: ['(-2)³ 算成 8', '(-3)² 算成 -9'],
      suggested_approach: '(-2)³=-8；(-3)²=9；-8×9=-72。',
      is_key: false,
      deep_analysis: '强调括号的重要性：(-2)³ 与 -2³ 含义不同。',
      similar_questions: [
        { question_text: '(-1)⁵ × (-2)² =', options: [], standard_answer: '-4', explanation: '-1×4=-4。', question_type: 'fill' },
      ],
    },
    {
      question_text: '4．|−4| + |3| − |−7| = ___。',
      knowledge_point: '绝对值',
      standard_answer: '0',
      difficulty: 1,
      teaching_focus: '绝对值表示距离，结果非负。',
      common_mistakes: ['漏掉绝对值符号', '把 |−7| 当 −7'],
      suggested_approach: '4+3-7=0。',
      is_key: false,
      deep_analysis: '基础题，巩固绝对值"去符号取正"的规则。',
      similar_questions: [
        { question_text: '|-5|-|-3|+|2|=', options: [], standard_answer: '4', explanation: '5-3+2=4。', question_type: 'fill' },
      ],
    },
  ]

  const lp2Existing = db.prepare(`SELECT id FROM lesson_preps WHERE owner_teacher_id = ? AND paper_name = ?`).get(teacherId, '七年级有理数运算专题') as { id: number } | undefined
  if (!lp2Existing) {
    db.prepare(`
      INSERT INTO lesson_preps (paper_name, subject, grade, material_type, lesson_summary, items_json, class_id, class_name, teacher_notes, owner_teacher_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      '七年级有理数运算专题',
      '数学',
      '七年级',
      'exercise_set',
      '本专题共 4 题，覆盖有理数加法、相反数、乘方、绝对值。重点是符号规则。',
      JSON.stringify(lp2Items),
      c2.id,
      c2.name,
      '',
      teacherId,
    )
  }
}

// ============== Step 6: 1 份客观题作业 + 5 条提交 ==============

function seedHomeworkWithSubmissions(teacherId: number, classes: DemoClass[], students: DemoStudent[]) {
  const c1 = classes[0]
  const c1Students = students.filter(s => s.class_id === c1.id)
  // 班里只有 3 个学生，我们要 5 条提交，从其他班借 2 个来不合实际——
  // 改成：c1 的 3 名学生各 1 条 + c2 的 2 名学生各 1 条共 5 条。但提交跨班级不合作业关联，所以改成 c1 全部 3 个 + 加 demo 数据时为这个作业临时关联 2 个 c2 学生做"客串"。
  // 更干净的做法：用 c1 的 3 个学生，每人提交 1 次共 3 条；再让 c2 抽 2 个学生提交 1 次（按作业不限班级也可以接受），共 5 条。

  const c2Students = students.filter(s => s.class_id === classes[1].id).slice(0, 2)
  const submissionStudents = [...c1Students, ...c2Students]  // 5 个学生

  const hwTitle = '八下数学·一元一次不等式单元测'
  const existing = db.prepare(`
    SELECT id FROM objective_homeworks WHERE owner_teacher_id = ? AND title = ?
  `).get(teacherId, hwTitle) as { id: number } | undefined
  if (existing) return // 已建过就跳过整段

  // 创建作业
  const hwRes = db.prepare(`
    INSERT INTO objective_homeworks (title, class_id, subject, description, status, deadline, published_at, owner_teacher_id)
    VALUES (?, ?, ?, ?, 'published', ?, datetime('now', '-3 days', 'localtime'), ?)
  `).run(
    hwTitle,
    c1.id,
    '数学',
    '本单元小测，覆盖不等式的解集表示、性质应用、应用题。10 道题，建议 20 分钟完成。',
    new Date(Date.now() + 7 * 86400_000).toISOString().slice(0, 10),
    teacherId,
  )
  const homeworkId = Number(hwRes.lastInsertRowid)

  // 10 道题
  const questions = [
    { type: 'single_choice', text: '不等式 2x-3 > 5 的解集是（ ）', options: ['x>1','x>4','x<4','x<1'], answer: 'B', kp: '不等式解集' },
    { type: 'single_choice', text: '若 a > b，则下列不等式一定成立的是（ ）', options: ['a-2 > b-2','-a > -b','a/(-3) > b/(-3)','a² > b²'], answer: 'A', kp: '不等式性质' },
    { type: 'single_choice', text: '不等式 -3x ≥ 6 的解集是（ ）', options: ['x ≥ 2','x ≤ 2','x ≥ -2','x ≤ -2'], answer: 'D', kp: '不等式性质（负数变号）' },
    { type: 'single_choice', text: '在数轴上表示 x ≤ 3 的图形，正确的是（ ）', options: ['空心向左','实心向左','实心向右','空心向右'], answer: 'B', kp: '数轴表示' },
    { type: 'single_choice', text: '满足 -2 < x ≤ 1 的整数解共有（ ）个', options: ['2','3','4','5'], answer: 'B', kp: '整数解' },
    { type: 'judge', text: '若 x < 5，则 -x > -5。', options: ['对','错'], answer: '对', kp: '不等式性质' },
    { type: 'judge', text: '不等式两边都加同一个数，不等号方向改变。', options: ['对','错'], answer: '错', kp: '不等式性质' },
    { type: 'single_choice', text: '已知 x-3 ≥ 0，则 x 的最小值是（ ）', options: ['0','3','-3','无最小值'], answer: 'B', kp: '不等式最小值' },
    { type: 'single_choice', text: '使不等式 2x+1 > x-4 成立的最小整数是（ ）', options: ['-5','-4','-3','-2'], answer: 'B', kp: '不等式求整数解' },
    { type: 'fill', text: '不等式 5-2x < 3 的解集是 ___。', options: [], answer: 'x > 1', kp: '不等式求解' },
  ]

  const insertQ = db.prepare(`
    INSERT INTO objective_questions (homework_id, question_type, question_text, options, standard_answer, knowledge_point, score, order_index)
    VALUES (?, ?, ?, ?, ?, ?, 10, ?)
  `)
  const questionIds: number[] = []
  questions.forEach((q, i) => {
    const r = insertQ.run(homeworkId, q.type, q.text, JSON.stringify(q.options), q.answer, q.kp, i)
    questionIds.push(Number(r.lastInsertRowid))
  })

  // 5 个提交，错题分布有梯度
  // 学生答案矩阵（10 题）—— 故意让不同知识点错的学生不同
  const studentAnswers: Record<string, string[]> = {
    [submissionStudents[0].name]: ['B','A','D','B','B','对','错','B','B','x > 1'],  // 全对，100
    [submissionStudents[1].name]: ['B','A','D','B','C','对','错','B','C','x > 1'],   // 错 5、9（整数解），80
    [submissionStudents[2].name]: ['B','C','D','B','B','对','对','B','B','x > 1'],   // 错 2、7（不等式性质），80
    [submissionStudents[3].name]: ['A','A','A','A','C','错','对','A','C','x < 1'],   // 错 1/3/4/5/6/7/8/9/10，10
    [submissionStudents[4].name]: ['B','A','A','B','C','对','错','B','B','x > 1'],   // 错 3、5（性质 / 整数解），80
  }

  const insertSub = db.prepare(`
    INSERT INTO objective_submissions (homework_id, student_name, student_id, total_score, max_score, submitted_at)
    VALUES (?, ?, ?, ?, ?, datetime('now', '-2 days', 'localtime'))
  `)
  const insertAns = db.prepare(`
    INSERT INTO objective_answers (submission_id, question_id, student_answer, is_correct, score, standard_answer, knowledge_point)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `)

  for (const stu of submissionStudents) {
    const answers = studentAnswers[stu.name]
    let totalScore = 0
    const subRes = insertSub.run(homeworkId, stu.name, stu.id, 0, 100)
    const subId = Number(subRes.lastInsertRowid)
    answers.forEach((ans, i) => {
      const correct = ans === questions[i].answer ? 1 : 0
      const score = correct ? 10 : 0
      totalScore += score
      insertAns.run(subId, questionIds[i], ans, correct, score, questions[i].answer, questions[i].kp)
    })
    db.prepare(`UPDATE objective_submissions SET total_score = ? WHERE id = ?`).run(totalScore, subId)
  }
}

// ============== Step 7: 1 份答题卡 + 3 份样例扫描 ==============

function seedAnswerSheet(teacherId: number, classes: DemoClass[], students: DemoStudent[]) {
  const c3 = classes[2]  // 五年级思维班——做答题卡演示
  const templateId = 'demo_sheet_v1_thinking'
  const existing = db.prepare(`SELECT id FROM answer_sheets WHERE template_id = ?`).get(templateId) as { id: number } | undefined
  if (existing) return

  const config = {
    paper_name: '五年级思维 · 第 8 周周测',
    subject: '数学',
    grade: '五年级',
    exam_batch: '演示样例 · 第 8 周',
    show_name: true,
    show_class: true,
    show_student_id: true,
    show_qr: true,
    page_size: 'A4',
    orientation: 'portrait',
    columns: 2,
    group_every: 5,
    questions: [
      { type: 'single_choice', start_no: 1, end_no: 15, options: ['A','B','C','D'] },
      { type: 'judge', start_no: 16, end_no: 20, options: ['对','错'] },
    ],
  }
  const standardAnswers = ['A','C','B','D','A','B','C','A','D','B','C','A','D','B','A','对','错','对','对','错']

  const r = db.prepare(`
    INSERT INTO answer_sheets (template_id, paper_name, config_json, layout_version, owner_teacher_id)
    VALUES (?, ?, ?, 'v1', ?)
  `).run(templateId, config.paper_name, JSON.stringify(config), teacherId)
  const sheetId = Number(r.lastInsertRowid)

  // 3 份扫描样例——五年级思维班的 2 个学生 + 1 个未识别姓名的"客串"
  const c3Students = students.filter(s => s.class_id === c3.id)
  const scanData = [
    {
      student: c3Students[0],
      // 答案矩阵：满分基准 + 故意错 3 题
      answers: ['A','C','B','D','A','B','C','A','D','B','C','A','D','C','A','对','对','对','对','错'],  // 错 14(B vs C)、17(对 vs 错)
    },
    {
      student: c3Students[1],
      answers: ['A','C','B','D','A','A','C','A','D','B','D','A','D','B','A','对','错','错','对','错'],  // 错 6/11/18
    },
    {
      // 演示"未识别姓名"用例：student_name = null
      student: null,
      answers: ['A','C','B','D','A','B','C','B','D','B','C','A','D','B','A','对','错','对','对','错'],  // 错 8
    },
  ]

  const insertScan = db.prepare(`
    INSERT INTO answer_sheet_scans (
      answer_sheet_id, student_id, student_name,
      photo_path, qr_decoded, recognized_answers, per_question_json, low_confidence_json,
      score, total, status, owner_teacher_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'done', ?, datetime('now', '-1 day', 'localtime'))
  `)

  for (const s of scanData) {
    const recognized: Record<string, string> = {}
    const perQ: Array<{ no: number; recognized: string; standard: string; correct: boolean; confidence: number }> = []
    let score = 0
    s.answers.forEach((ans, i) => {
      const no = i + 1
      recognized[String(no)] = ans
      const correct = ans === standardAnswers[i]
      if (correct) score += 1
      perQ.push({ no, recognized: ans, standard: standardAnswers[i], correct, confidence: 0.95 })
    })
    insertScan.run(
      sheetId,
      s.student?.id ?? null,
      s.student?.name ?? null,
      '/demo/answer-sheet-sample.svg',   // 占位图：public/demo/answer-sheet-sample.svg
      s.student?.name ? `STU:${s.student.id}` : null,
      JSON.stringify(recognized),
      JSON.stringify(perQ),
      JSON.stringify([]),
      score,
      20,
      teacherId,
    )
  }
}

// ============== 主流程 ==============

console.log('================================================')
console.log('Demo 种子数据生成 (' + (RESET ? 'RESET 模式' : '幂等模式') + ')')
console.log('================================================')

const teacherId = ensureDemoTeacher()
console.log(`✓ demo_teacher (id=${teacherId})`)

if (RESET) {
  console.log('\n[1/5] 清理旧数据...')
  wipeDemo(teacherId)
}

console.log('\n[2/5] 班级...')
const classes = seedClasses(teacherId)
classes.forEach(c => console.log(`  ✓ ${c.name} (id=${c.id})`))

console.log('\n[3/5] 学生...')
const students = seedStudents(classes)
console.log(`  ✓ 共 ${students.length} 名学生`)

console.log('\n[4/5] 备课（含 AI 解析）...')
seedLessonPreps(teacherId, classes)
console.log('  ✓ 八下期中模拟·几何模块')
console.log('  ✓ 七年级有理数运算专题')

console.log('\n[5/5] 客观题作业 + 答题卡...')
seedHomeworkWithSubmissions(teacherId, classes, students)
console.log('  ✓ 八下数学·一元一次不等式单元测（含 5 条提交）')
seedAnswerSheet(teacherId, classes, students)
console.log('  ✓ 五年级思维·第 8 周周测答题卡（含 3 份扫描样例）')

console.log('\n================================================')
console.log('完成')
console.log('================================================')
