import type { ClearanceStatus } from '../../types/database'
import { ItemStatusCapsule } from './ItemStatusCapsule'

export function StatusLegend({
  statuses,
}: {
  statuses: Array<Pick<ClearanceStatus, 'key' | 'name' | 'color' | 'definition'>>
}) {
  if (!statuses.length) return null

  return (
    <section aria-label="Status legend" className="rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">Status guide</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {statuses.map((status) => (
          <li key={status.key} className="flex items-start gap-3">
            <ItemStatusCapsule status={status} />
            <p className="min-w-0 pt-1 text-sm leading-5 text-slate-600">{status.definition}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
