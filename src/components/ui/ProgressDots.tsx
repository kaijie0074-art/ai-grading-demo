// 同类练习进度（3 个方块）
interface ProgressDotsProps {
  total: number
  done: number
  correct: number  // 已做的题里答对的数量
  className?: string
}

export default function ProgressDots({ total, done, correct, className = '' }: ProgressDotsProps) {
  const dots = Array.from({ length: total }, (_, i) => {
    if (i >= done) return 'pending'
    // 简化：correct 个对 + (done - correct) 个错；前 correct 个标对，剩余标错
    return i < correct ? 'correct' : 'wrong'
  })
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      {dots.map((d, i) => (
        <span
          key={i}
          className={`w-2.5 h-2.5 rounded-xs ${
            d === 'correct' ? 'bg-success' : d === 'wrong' ? 'bg-danger' : 'bg-n-200'
          }`}
        />
      ))}
    </div>
  )
}
