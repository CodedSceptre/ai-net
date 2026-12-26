import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContainer } from '../components/common/Toast'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: string
  message: string
  type: ToastType
  /** Sticky toasts use 0 and never auto-dismiss. */
  duration: number
  count?: number
  action?: ToastAction
  createdAt: number
}

export interface ToastOptions {
  duration?: number
  action?: ToastAction
}

export interface ToastContextValue {
  toasts: Toast[]
  showToast: (message: string, type?: ToastType, durationOrOptions?: number | ToastOptions) => string
  dismissToast: (id: string) => void
}

/**
 * Auto-dismiss windows. The Toast component owns the actual timer (so hover can
 * pause it); the provider only stores the duration on each toast.
 */
const defaultDurations: Record<ToastType, number> = {
  success: 5000,
  info: 5000,
  warning: 8000,
  error: 0,
}

export const ToastContext = createContext<ToastContextValue | undefined>(undefined)

const MAX_VISIBLE_TOASTS = 3

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef<Map<string, number>>(new Map())

  const dismissToast = useCallback((id: string) => {
    const t = timers.current.get(id)
    if (t) {
      window.clearTimeout(t)
      timers.current.delete(id)
    }
    setToasts((prev) => prev.filter((toast) => toast.id !== id))
  }, [])

  const showToast = useCallback(
    (message: string, type: ToastType = 'info', durationOrOptions: number | ToastOptions = defaultDurations[type]) => {
      // Normalize options: allow legacy number or {duration, action}
      let duration: number
      let action: ToastAction | undefined
      if (typeof durationOrOptions === 'number') {
        duration = durationOrOptions
      } else {
        duration = durationOrOptions.duration ?? defaultDurations[type]
        action = durationOrOptions.action
      }

      const trimmed = message.trim()
      if (!trimmed) return ''

      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2)

      const toast: Toast = {
        id,
        message: trimmed,
        type,
        duration,
        count: 1,
        action,
        createdAt: Date.now(),
      }

      // Stacking: keep at most 3 visible toasts, dropping the oldest.
      setToasts((prev) => {
        const next = [...prev, toast]
        return next.length > MAX_VISIBLE_TOASTS
          ? next.slice(next.length - MAX_VISIBLE_TOASTS)
          : next
      })

      return id
    },
    [],
  )

  // External dispatch support (used by services/api.ts notifyToast)
  useEffect(() => {
    const handleExternalToast = (event: Event) => {
      const customEvent = event as CustomEvent<{
        message?: string
        type?: ToastType
        duration?: number
        action?: ToastAction
      }>
      const message = customEvent.detail?.message
      if (!message) return
      const t = customEvent.detail?.type ?? 'info'
      const dur = customEvent.detail?.duration ?? defaultDurations[t]
      const act = customEvent.detail?.action
      showToast(message, t, act ? { duration: dur, action: act } : dur)
    }

    window.addEventListener('app-toast', handleExternalToast as EventListener)
    return () => window.removeEventListener('app-toast', handleExternalToast as EventListener)
  }, [showToast])

  // Defensive timer cleanup on unmount (individual timers live in Toast)
  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer))
      pending.clear()
    }
  }, [])

  const value = useMemo<ToastContextValue>(() => ({ toasts, showToast, dismissToast }), [toasts, showToast, dismissToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    // Fallback for isolated tests without provider (see hooks/useToast)
    return {
      toasts: [],
      showToast: () => '',
      dismissToast: () => {},
    } as unknown as ToastContextValue
  }
  return ctx
}
