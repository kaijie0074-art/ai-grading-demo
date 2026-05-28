/**
 * QuestionText：渲染含 [图片N] / [公式N] / markdown 图片 的题干文本
 *
 * 支持三种内联标记：
 *   1. [图片N]      → 如果传了 imagesBaseUrl，渲染为 <img src="{base}/img_N.png">；否则降级为图片占位 chip
 *   2. ![alt](url)  → markdown 图片语法，渲染为 <img src="url">（用于 objective_questions 这类自包含数据）
 *   3. [公式N] / [公式] → 灰色 chip 提示，表示这里原本有未推断出的公式
 *
 * 学生答题、错题本、教师作业详情、提交链接等多处展示题干的地方应统一使用本组件，
 * 避免每处都重新实现一遍占位符解析。
 *
 * imagesBaseUrl 用法示例：'/uploads/exam_1778745514056/images'
 *   - 后端通过 objective-homeworks/[id] 返回 images_base_url 字段
 *   - 如果题目里只用了 markdown 图片语法，imagesBaseUrl 不传也能正常渲染
 */
import React from 'react'

interface QuestionTextProps {
  text: string
  imagesBaseUrl?: string
  className?: string
  // imgClassName 控制 <img> 的样式（错题卡片缩略图 vs 答题正文大图等场景不同）
  imgClassName?: string
}

// 用正则一次性切出 [图片N] / [公式N] / ![alt](url) 三类标记
// 顺序：先匹配 markdown 图片（避免被 [图片N] 抢走），再匹配 [图片N]、[公式N]
const TOKEN_REGEX = /(!\[[^\]]*\]\([^)]+\)|\[图片\d+\]|\[公式\d*\])/g

export function QuestionText({
  text,
  imagesBaseUrl,
  className,
  imgClassName = 'my-2 max-w-[280px] max-h-[200px] w-auto h-auto rounded border border-n-200 inline-block object-contain',
}: QuestionTextProps) {
  if (!text) return null

  const parts = text.split(TOKEN_REGEX)
  return (
    <span className={className}>
      {parts.map((p, i) => {
        if (!p) return null

        // markdown 图片：![alt](/path/to/img.png)
        const md = p.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
        if (md) {
          const alt = md[1] || '图'
          // 公式图（alt="公式"）走小尺寸行内样式，几何图走大尺寸 imgClassName
          const isFormula = alt === '公式' || /\/eq_\d+\.png/.test(md[2])
          const cls = isFormula
            ? 'inline-block align-middle max-h-[1.8em] w-auto mx-0.5'
            : imgClassName
          // onError fallback：如果 .png 加载失败试 .jpeg / .jpg；都失败则隐藏
          const imgEl = (
            <img
              src={md[2]}
              alt={alt}
              className={cls}
              onError={(e) => {
                const img = e.target as HTMLImageElement
                const tried = img.dataset.tried || ''
                const url = img.src
                if (!tried.includes('jpeg') && /\.png(\?|$)/i.test(url)) {
                  img.dataset.tried = tried + 'jpeg,'
                  img.src = url.replace(/\.png(\?|$)/i, '.jpeg$1')
                } else if (!tried.includes('jpg') && /\.(png|jpeg)(\?|$)/i.test(url)) {
                  img.dataset.tried = tried + 'jpg,'
                  img.src = url.replace(/\.(png|jpeg)(\?|$)/i, '.jpg$2')
                } else {
                  img.style.display = 'none'
                }
              }}
              onLoad={(e) => {
                if (isFormula) return // 公式图不做装饰过滤（公式本身可能宽高比悬殊）
                // 装饰 banner 兜底：极端宽高比 > 5 或 < 1/5、或极小图视为装饰自动隐藏
                const img = e.target as HTMLImageElement
                const w = img.naturalWidth, h = img.naturalHeight
                if (w > 0 && h > 0) {
                  const ratio = w / h
                  if (ratio > 5 || ratio < 1 / 5 || w < 50 || h < 50) {
                    img.style.display = 'none'
                  }
                }
              }}
            />
          )
          // 公式图：行内显示，不可点击；几何 / 配图：包一层 <a>，点击在新标签页看大图
          return isFormula ? (
            <span key={i}>{imgEl}</span>
          ) : (
            <a
              key={i}
              href={md[2]}
              target="_blank"
              rel="noreferrer"
              title="点击查看大图"
              className="inline-block"
            >
              {imgEl}
            </a>
          )
        }

        // [图片N]
        const imgM = p.match(/^\[图片(\d+)\]$/)
        if (imgM) {
          if (imagesBaseUrl) {
            return (
              <img
                key={i}
                src={`${imagesBaseUrl}/img_${imgM[1]}.png`}
                alt={`图${imgM[1]}`}
                className={imgClassName}
                onError={(e) => {
                  const img = e.target as HTMLImageElement
                  const tried = img.dataset.tried || ''
                  const url = img.src
                  if (!tried.includes('jpeg') && /\.png(\?|$)/i.test(url)) {
                    img.dataset.tried = tried + 'jpeg,'
                    img.src = url.replace(/\.png(\?|$)/i, '.jpeg$1')
                  } else if (!tried.includes('jpg') && /\.(png|jpeg)(\?|$)/i.test(url)) {
                    img.dataset.tried = tried + 'jpg,'
                    img.src = url.replace(/\.(png|jpeg)(\?|$)/i, '.jpg$2')
                  } else {
                    img.style.display = 'none'
                  }
                }}
              />
            )
          }
          // 没有 imagesBaseUrl：降级为提示 chip
          return (
            <span
              key={i}
              className="inline-block px-1.5 py-0.5 text-[11px] bg-n-100 text-n-500 rounded mx-0.5"
            >
              图片{imgM[1]}
            </span>
          )
        }

        // [公式N] / [公式]：未能转图或 AI 凭空造的占位符——前端兜底渲染成 `___`（填空标准占位）
        // 不再显示橙色"公式"chip 骚扰用户；详见 src/lib/sanitize-formula.ts 说明
        if (/^\[公式\d*\]$/.test(p)) {
          return <React.Fragment key={i}>___</React.Fragment>
        }

        // 普通文本
        return <React.Fragment key={i}>{p}</React.Fragment>
      })}
    </span>
  )
}

export default QuestionText
