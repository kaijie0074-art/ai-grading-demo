import type { Metadata } from 'next'
import { Noto_Sans_SC, Noto_Serif_SC, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { FeedbackProvider } from '@/components/ui/feedback'
import DemoBanner from '@/components/DemoBanner'

const sans = Noto_Sans_SC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
})

const serif = Noto_Serif_SC({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-serif',
  display: 'swap',
})

const mono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
})

/**
 * 全站强制动态渲染。
 * 本系统所有页面均为 'use client' 且需登录后按用户/请求取数，静态预渲染无收益；
 * 且 TeacherShell 等共用组件调用 useSearchParams()，静态预渲染会触发
 * Next.js 14 的 "missing-suspense-with-csr-bailout" 构建错误。
 */
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: '砺学 · 教培辅助系统',
  description: '教培机构内部使用的作业管理与自动批改系统',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="zh-CN" className={`${sans.variable} ${serif.variable} ${mono.variable}`}>
      <body className="font-sans antialiased">
        <DemoBanner />
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  )
}
