import { CheckCircle2 } from 'lucide-react'
import type { PublicClassProgress } from '../../types/database'

export function ClassProgressCard({
  progress,
}: {
  progress: PublicClassProgress | null
}) {
  const cleared = progress?.cleared_count ?? 0
  const total = progress?.total_count ?? 0
  const percent = total === 0 ? 0 : Math.min(100, Math.max(0, progress?.percent ?? 0))

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">Class progress</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
            {cleared} <span className="text-slate-400">/ {total}</span> Cleared
          </h2>
        </div>
        <div className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <CheckCircle2 aria-hidden="true" size={22} />
        </div>
      </div>
      <div className="mt-5 flex items-center gap-3">
        <div
          role="progressbar"
          aria-label="Class clearance progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${percent}% of students cleared`}
          className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
        <span className="min-w-12 text-right text-sm font-semibold tabular-nums text-slate-700">
          {percent}%
        </span>
      </div>
    </section>
  )
}
