import TeacherShell from '@/components/teacher/TeacherShell'

export default function TeacherLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-teacher min-h-screen">
      <TeacherShell>{children}</TeacherShell>
    </div>
  )
}
