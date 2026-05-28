import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: '学生学习中心',
  description: '完成作业、巩固错题、追踪进步',
}

export default function StudentLayout({ children }: { children: React.ReactNode }) {
  return <div className="theme-student min-h-screen">{children}</div>
}
