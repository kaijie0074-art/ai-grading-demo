// Generates test PDF materials for QA end-to-end testing.
const PDFDocument = require('pdfkit')
const fs = require('fs')
const path = require('path')

const FONT = '/System/Library/Fonts/Supplemental/Arial Unicode.ttf'
const OUT = path.join(__dirname, '..', 'qa-materials')
if (!fs.existsSync(OUT)) fs.mkdirSync(OUT, { recursive: true })

function makePdf(name, title, lines) {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 })
    const file = path.join(OUT, name)
    const stream = fs.createWriteStream(file)
    doc.pipe(stream)
    doc.registerFont('cjk', FONT)
    doc.font('cjk')
    doc.fontSize(16).text(title, { align: 'center' })
    doc.moveDown()
    doc.fontSize(11)
    for (const line of lines) {
      doc.text(line, { lineGap: 3 })
      doc.moveDown(0.4)
    }
    doc.end()
    stream.on('finish', () => { console.log('wrote', file); resolve(file) })
  })
}

async function main() {
  // 1. 客观题文档 — 用于题库导入 / 客观题作业导入
  await makePdf('questions.pdf', '七年级数学客观题练习', [
    '一、单选题',
    '1. 下列各数中，最小的负数是（ ）  A. -3   B. -1   C. 0   D. 2',
    '2. 计算 (-2) + 5 的结果是（ ）  A. -7   B. -3   C. 3   D. 7',
    '3. 若 x = 3，则 2x - 1 的值是（ ）  A. 4   B. 5   C. 6   D. 7',
    '二、判断题',
    '4. 两个负数相加，结果一定是负数。（ ）',
    '5. 绝对值等于本身的数一定是正数。（ ）',
    '三、填空题',
    '6. -7 的相反数是 ______。',
    '7. 一个数的绝对值是 5，这个数是 ______。',
    '',
    '参考答案：1.B  2.C  3.B  4.对  5.错  6.7  7.±5',
  ])

  // 2. 试卷文档 — 用于试卷导入（含主观题）
  await makePdf('exam.pdf', '2025学年七年级数学期中测试卷', [
    '一、选择题（每题3分）',
    '1. -5 的绝对值是（ ）  A. -5   B. 5   C. 0   D. 1/5',
    '2. 下列运算正确的是（ ）  A. 2+3=6  B. 2×3=5  C. 2³=8  D. -2²=4',
    '二、填空题（每题3分）',
    '3. 计算：3 - (-4) = ______。',
    '4. 单项式 -3x²y 的系数是 ______。',
    '三、解答题（每题10分）',
    '5. 解方程：2x + 5 = 3x - 7。',
    '6. 某商店将一件商品按进价提高40%后标价，再打8折出售，售价为224元。求这件商品的进价。',
  ])

  // 3. 备课资料 — 用于备课解析
  await makePdf('lesson.pdf', '七年级数学《一元一次方程》备课资料', [
    '课题：一元一次方程的解法',
    '教学目标：',
    '1. 理解一元一次方程的概念，能识别一元一次方程。',
    '2. 掌握移项、合并同类项、系数化为1等解方程的基本步骤。',
    '3. 能利用一元一次方程解决简单的实际问题。',
    '教学重点：解一元一次方程的一般步骤。',
    '教学难点：去分母与去括号时的符号处理。',
    '典型例题：',
    '例1：解方程 3x - 7 = 2x + 5。',
    '例2：解方程 (x-1)/2 = (2x+1)/3。',
    '课堂小结：解方程要遵循等式的性质，注意移项变号。',
  ])

  console.log('done')
}
main()
