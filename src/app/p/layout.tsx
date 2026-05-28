import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '家长学习档案',
  description: '查看孩子的学习表现和成长报告',
}

export default function ParentLayout({ children }: { children: React.ReactNode }) {
  return <div className="theme-parent min-h-screen font-sans">{children}</div>
}
