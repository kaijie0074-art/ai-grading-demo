'use client'

/**
 * 做作业页的加载态 / 错误态全屏视图。纯展示，行为通过 props 进。
 */

export function LoadingView() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-n-50">
      <div className="text-center">
        <div className="w-10 h-10 border-4 border-student/30 border-t-student rounded-full animate-spin mx-auto mb-3"></div>
        <p className="text-n-500">加载中...</p>
      </div>
    </div>
  )
}

export function ErrorView({ error, viewStudent }: { error: string; viewStudent: string | null }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-n-50 px-4">
      <div className="text-center">
        <p className="text-6xl mb-4"> :( </p>
        <p className="text-n-600 text-lg font-medium mb-6">{error}</p>
        <button
          onClick={() => {
            if (viewStudent) {
              window.history.back()
            } else {
              const classId = localStorage.getItem('student_class_id')
              const name = localStorage.getItem('student_name')
              if (classId && name) {
                window.location.href = `/s/dashboard?classId=${classId}&studentName=${encodeURIComponent(name)}`
              } else {
                window.location.href = '/s'
              }
            }
          }}
          className="px-6 py-3 bg-student text-white rounded-xl font-medium shadow-cta active:scale-[0.99] transition"
        >
          返回学习中心
        </button>
      </div>
    </div>
  )
}
