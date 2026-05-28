'use client'

import { ReactNode, useCallback, useEffect, useRef } from 'react'
import { X } from 'lucide-react'

/**
 * 通用弹窗。统一处理：
 * - Esc 关闭
 * - 焦点陷阱（Tab 不会跑出弹窗）+ 关闭后恢复原焦点
 * - role="dialog" / aria-modal 无障碍语义
 * - 点击遮罩关闭（closeOnBackdrop，默认开）
 */
interface ModalProps {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  closeOnBackdrop?: boolean
}

const SIZE_CLS = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-3xl',
}

export default function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null)
  const prevFocusRef = useRef<HTMLElement | null>(null)

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
        return
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
        )
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    },
    [onClose],
  )

  useEffect(() => {
    if (!open) return
    prevFocusRef.current = document.activeElement as HTMLElement | null
    document.addEventListener('keydown', handleKeyDown, true)
    // 进入弹窗后把焦点移到面板内第一个可聚焦元素
    const t = setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>(
        'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])',
      )
      ;(focusable ?? panelRef.current)?.focus()
    }, 0)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.body.style.overflow = prevOverflow
      clearTimeout(t)
      prevFocusRef.current?.focus?.()
    }
  }, [open, handleKeyDown])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={closeOnBackdrop ? e => { if (e.target === e.currentTarget) onClose() } : undefined}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={`w-full ${SIZE_CLS[size]} bg-white rounded-lg shadow-overlay outline-none max-h-[90vh] flex flex-col`}
      >
        {title != null && (
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-n-200 shrink-0">
            <h2 className="text-[15px] font-semibold text-n-900">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="w-7 h-7 inline-flex items-center justify-center rounded text-n-400 hover:bg-n-100 hover:text-n-700"
            >
              <X size={16} />
            </button>
          </div>
        )}
        <div className="px-5 py-4 overflow-y-auto">{children}</div>
        {footer != null && (
          <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-n-200 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}
