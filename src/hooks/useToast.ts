import { useCallback, useEffect, useRef, useState } from 'react'

export type ToastKind = 'success' | 'error'

export interface ToastMessage {
  message: string
  kind: ToastKind
}

export function useToast() {
  const [toast, setToast] = useState<ToastMessage | null>(null)
  const timer = useRef<number | null>(null)

  const showToast = useCallback((message: string, kind: ToastKind = 'success') => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    setToast({ message, kind })
    timer.current = window.setTimeout(() => setToast(null), 3500)
  }, [])

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  return { toast, showToast, clearToast: () => setToast(null) }
}
