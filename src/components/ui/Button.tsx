'use client'

import { ButtonHTMLAttributes, forwardRef } from 'react'
import { Loader2 } from 'lucide-react'

/**
 * 通用按钮。
 * - variant=primary 用当前主题色（CSS 变量 --accent，随 theme-teacher/student/parent 自动变）
 * - loading=true 自动禁用并显示 spinner，天然防双击重复提交
 */
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'
type Size = 'sm' | 'md' | 'lg'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
  loading?: boolean
}

const VARIANT_CLS: Record<Variant, string> = {
  primary: 'text-white border-transparent hover:opacity-90',
  secondary: 'bg-white text-n-700 border-n-300 hover:bg-n-50',
  danger: 'bg-danger text-white border-transparent hover:opacity-90',
  ghost: 'bg-transparent text-n-600 border-transparent hover:bg-n-100',
}

const SIZE_CLS: Record<Size, string> = {
  sm: 'h-8 px-3 text-[12.5px] gap-1 rounded',
  md: 'h-10 px-4 text-[13.5px] gap-1.5 rounded',
  lg: 'h-11 px-5 text-[14px] gap-2 rounded-lg',
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading = false, disabled, className = '', children, style, type, ...rest },
  ref,
) {
  const isPrimary = variant === 'primary'
  return (
    <button
      ref={ref}
      type={type ?? 'button'}
      disabled={disabled || loading}
      style={isPrimary ? { backgroundColor: 'var(--accent)', ...style } : style}
      className={`inline-flex items-center justify-center border font-medium transition disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLS[variant]} ${SIZE_CLS[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 size={size === 'sm' ? 13 : 14} className="animate-spin" />}
      {children}
    </button>
  )
})

export default Button
