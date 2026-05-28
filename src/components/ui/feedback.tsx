'use client'

import { createContext, useCallback, useContext, useRef, useState, ReactNode } from 'react'
import { CheckCircle2, XCircle, Info, AlertTriangle } from 'lucide-react'
import Modal from './Modal'
import Button from './Button'

/**
 * 全站轻量反馈层：toast 提示 + confirm 确认弹窗。
 * 替代原生 alert() / confirm()（阻塞、丑、在移动端壳里很违和）。
 * 在根 layout 挂一个 <FeedbackProvider>，组件里用 useToast() / useConfirm()。
 */

type ToastType = 'success' | 'error' | 'info'
interface ToastItem { id: number; message: string; type: ToastType }

interface ConfirmOptions {
  title?: string
  message: ReactNode
  confirmText?: string
  cancelText?: string
  danger?: boolean
}

interface FeedbackCtx {
  toast: (message: string, type?: ToastType) => void
  confirm: (opts: ConfirmOptions) => Promise<boolean>
}

const Ctx = createContext<FeedbackCtx | null>(null)

const TOAST_ICON: Record<ToastType, ReactNode> = {
  success: <CheckCircle2 size={15} className="text-success" />,
  error: <XCircle size={15} className="text-danger" />,
  info: <Info size={15} className="text-info" />,
}

let _seq = 0

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null)
  const resolveRef = useRef<((v: boolean) => void) | null>(null)

  const toast = useCallback((message: string, type: ToastType = 'info') => {
    const id = ++_seq
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3600)
  }, [])

  const confirm = useCallback((opts: ConfirmOptions) => {
    setConfirmState(opts)
    return new Promise<boolean>(resolve => { resolveRef.current = resolve })
  }, [])

  const settle = useCallback((v: boolean) => {
    resolveRef.current?.(v)
    resolveRef.current = null
    setConfirmState(null)
  }, [])

  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}

      {/* toast 栈 */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex flex-col items-center gap-2 pointer-events-none">
        {toasts.map(t => (
          <div
            key={t.id}
            role="status"
            className="pointer-events-auto flex items-center gap-2 bg-white border border-n-200 shadow-overlay rounded-lg px-3.5 py-2.5 text-[13px] text-n-800 max-w-[90vw]"
          >
            {TOAST_ICON[t.type]}
            <span>{t.message}</span>
          </div>
        ))}
      </div>

      {/* confirm 弹窗 */}
      <Modal
        open={confirmState !== null}
        onClose={() => settle(false)}
        size="sm"
        title={confirmState?.title ?? '请确认'}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => settle(false)}>
              {confirmState?.cancelText ?? '取消'}
            </Button>
            <Button
              variant={confirmState?.danger ? 'danger' : 'primary'}
              size="sm"
              onClick={() => settle(true)}
            >
              {confirmState?.confirmText ?? '确定'}
            </Button>
          </>
        }
      >
        <div className="flex gap-2.5 text-[13px] text-n-700 leading-relaxed">
          {confirmState?.danger && <AlertTriangle size={18} className="text-danger shrink-0 mt-0.5" />}
          <div>{confirmState?.message}</div>
        </div>
      </Modal>
    </Ctx.Provider>
  )
}

function useFeedback(): FeedbackCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast/useConfirm 必须在 <FeedbackProvider> 内使用')
  return ctx
}

/** toast(message, 'success'|'error'|'info') */
export function useToast() {
  return useFeedback().toast
}

/** const confirm = useConfirm(); if (await confirm({ message })) {...} */
export function useConfirm() {
  return useFeedback().confirm
}
