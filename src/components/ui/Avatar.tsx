// 圆形头像 — 取姓名首字，按姓做色相分散
interface AvatarProps {
  name: string
  size?: number
  tone?: 'accent' | 'neutral'
  className?: string
}

// 根据字符串生成稳定的色相，让不同人的头像视觉上区分
function hashHue(name: string): number {
  let h = 0
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360
  return h
}

export default function Avatar({ name, size = 32, tone = 'accent', className = '' }: AvatarProps) {
  const initial = name?.[0] ?? '?'
  const fontSize = Math.round(size * 0.42)

  if (tone === 'neutral') {
    return (
      <div
        className={`rounded-full bg-n-100 text-n-700 font-medium flex items-center justify-center shrink-0 ${className}`}
        style={{ width: size, height: size, fontSize }}
      >
        {initial}
      </div>
    )
  }

  const hue = hashHue(name)
  return (
    <div
      className={`rounded-full font-medium flex items-center justify-center shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        fontSize,
        background: `oklch(0.94 0.04 ${hue})`,
        color: `oklch(0.42 0.14 ${hue})`,
      }}
    >
      {initial}
    </div>
  )
}
