import { CheckCircle2, CircleAlert, X } from 'lucide-react'
import type { ToastMessage } from '../../hooks/useToast'

export function Toast({
  toast,
  onDismiss,
}: {
  toast: ToastMessage | null
  onDismiss: () => void
}) {
  if (!toast) return null

  const isError = toast.kind === 'error'
  const Icon = isError ? CircleAlert : CheckCircle2

  return (
    <div
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
      className={`fixed bottom-4 left-4 right-4 z-[70] mx-auto flex min-h-12 max-w-lg items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg sm:bottom-6 ${
        isError ? 'bg-rose-950 text-white' : 'bg-slate-950 text-white'
      }`}
    >
      <Icon aria-hidden="true" size={18} />
      <p className="min-w-0 flex-1">{toast.message}</p>
      <button
        type="button"
        aria-label="Dismiss message"
        onClick={onDismiss}
        className="flex size-10 shrink-0 items-center justify-center rounded-lg hover:bg-white/10"
      >
        <X aria-hidden="true" size={17} />
      </button>
    </div>
  )
}
