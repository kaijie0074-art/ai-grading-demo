/**
 * 答题卡专用字体（@fontsource/noto-sans-sc）。
 *
 * 必要性：Chrome 的"另存为 PDF"只嵌入通过 @font-face 加载的字体；系统字体（PingFang SC）
 * 不会被嵌入。结果是 PDF 引用了字体名字但没字形，WPS / 其他 PDF 阅读器打开就是空白。
 *
 * @fontsource 提供完整 CJK 子集（chinese-simplified ~1.1MB woff2），import 后浏览器
 * 会从我们服务器下载字体文件，渲染和 PDF 嵌入都用同一份字体，跨平台稳定。
 */
import '@fontsource/noto-sans-sc/400.css'
import '@fontsource/noto-sans-sc/500.css'
import '@fontsource/noto-sans-sc/700.css'
import '@fontsource/noto-sans-sc/chinese-simplified-400.css'
import '@fontsource/noto-sans-sc/chinese-simplified-500.css'
import '@fontsource/noto-sans-sc/chinese-simplified-700.css'

export default function AnswerSheetsLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
