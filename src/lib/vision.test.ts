import { describe, it, expect } from 'vitest'
import { latexToReadable } from './vision'

/**
 * latexToReadable 单元测试。
 * 重点回归：vision 模型 / 结构化 AI 常把单个变量包成 \( a \)，
 * 这些 LaTeX 行内 / 行间定界符必须被剥掉，只留里面的内容。
 */
describe('latexToReadable — LaTeX 定界符剥离', () => {
  it('剥掉 \\( \\) 行内定界符，连带内侧空格（用户实测原题）', () => {
    expect(
      latexToReadable(
        '14. 如图，在一个长为\\( a \\)，宽为\\( b \\)的长方形内剪去两个半径为\\( b \\)的扇形，则空白部分的面积为____（用含\\( a,b \\)的整式表示）。',
      ),
    ).toBe(
      '14. 如图，在一个长为a，宽为b的长方形内剪去两个半径为b的扇形，则空白部分的面积为____（用含a,b的整式表示）。',
    )
  })

  it('单个变量 \\( a \\) 还原成 a，不留多余空格', () => {
    expect(latexToReadable('每件盈利为\\( a \\)元')).toBe('每件盈利为a元')
  })

  it('剥掉定界符后保留内部已有内容（含运算符与空格）', () => {
    expect(latexToReadable('若\\( x² + x - 1 = 0 \\)，则')).toBe('若x² + x - 1 = 0，则')
  })

  it('剥掉 \\[ \\] 行间定界符', () => {
    expect(latexToReadable('结果为\\[ x>3 \\]')).toBe('结果为x>3')
  })

  it('一行里多组定界符全部剥掉', () => {
    expect(latexToReadable('\\( a \\)，\\( b \\)两数的平方和')).toBe('a，b两数的平方和')
  })

  it('定界符 + LaTeX 命令同时存在：命令转可读、定界符剥掉', () => {
    expect(latexToReadable('系数为\\( \\dfrac{1}{8} \\)的项')).toBe('系数为(1)/(8)的项')
  })

  it('不影响普通圆括号（无反斜杠）', () => {
    expect(latexToReadable('点P(a,b)在第四象限')).toBe('点P(a,b)在第四象限')
  })

  it('不吃掉换行符', () => {
    expect(latexToReadable('第一行\\( a \\)\n第二行\\( b \\)')).toBe('第一行a\n第二行b')
  })

  it('空字符串原样返回', () => {
    expect(latexToReadable('')).toBe('')
  })
})
