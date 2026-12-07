import { AlertCircle, CheckCircle2 } from 'lucide-react'
import type { PublicStudentSummary } from '../../types/database'

export function StatusBadge({
  status,
}: {
  status: PublicStudentSummary['status']
}) {
  const isCleared = status === 'Cleared'
  const Icon = isCleared ? CheckCircle2 : AlertCircle

  return (
    <span
      className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        isCleared
          ? 'bg-emerald-100 text-emerald-800'
          : 'bg-amber-100 text-amber-900'
      }`}
    >
      <Icon aria-hidden="true" size={14} />
      {status}
    </span>
  )
}
