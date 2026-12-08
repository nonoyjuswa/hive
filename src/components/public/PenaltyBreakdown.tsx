import { useEffect, useState } from 'react'
import { usePenaltyTiers } from '../../hooks/usePenaltyTiers'
import type { PenaltyTier, StudentPenalty } from '../../types/database'
import { formatPeso } from '../../utils/currency'
import { findTier, groupComparison, tierCost } from '../../utils/penalty'

export function PenaltyBreakdown({ penalty }: { penalty: StudentPenalty }) {
  const { load } = usePenaltyTiers()
  const [tiers, setTiers] = useState<PenaltyTier[]>([])
  const [counts, setCounts] = useState([0, 0, 0, 0])

  useEffect(() => {
    void load().then(setTiers).catch((error) => console.error('Unable to load penalty tiers:', error))
  }, [load])

  const individualTier = findTier(tiers, 'individual', penalty.total_penalties)
  const offsets = penalty.offsets.filter((offset) => offset.done).length
  const hasFriendCount = counts.some((count) => count > 0)
  const comparison = hasFriendCount
    ? groupComparison(tiers, [penalty.total_penalties, ...counts])
    : null

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-lg font-semibold text-slate-950">CSS penalty breakdown</h3>

      <div className="grid gap-2 sm:grid-cols-3">
        {penalty.events.map((event) => (
          <div key={event.key} className="rounded-xl bg-slate-50 p-3 text-sm">
            <span className="block text-xs text-slate-500">{event.label}</span>
            <strong>{event.absences} absent</strong>
            <span className="mt-1 block text-xs text-slate-600">
              {event.session_count} {event.session_count === 1 ? 'session' : 'sessions'}
            </span>
          </div>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {penalty.offsets.map((offset) => (
          <div
            key={offset.key}
            className={`rounded-xl p-3 text-sm ${offset.done ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50 text-slate-700'}`}
          >
            <span className="block text-xs">{offset.label}</span>
            <strong>{offset.done ? 'Done' : 'Not done'}</strong>
          </div>
        ))}
      </div>

      <p className="text-sm font-medium text-slate-800">
        Absences {penalty.absences} - offsets {offsets} = {penalty.total_penalties} penalties
      </p>

      <div className="rounded-xl border border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-800">Individual tier</p>
        {individualTier ? (
          <>
            <ul className="mt-3 space-y-2 text-sm">
              {individualTier.items.map((item) => (
                <li key={item.sort} className="flex justify-between gap-3">
                  <span>{item.qty} × {item.item_name}{item.detail ? ` — ${item.detail}` : ''}</span>
                  <strong className="shrink-0 tabular-nums">{formatPeso(item.qty * item.unit_price)}</strong>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-right text-lg font-semibold">{formatPeso(tierCost(individualTier))}</p>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-600">
            {penalty.total_penalties === 0
              ? 'No penalties. Nothing to buy.'
              : 'No cost estimate is available for this penalty count.'}
          </p>
        )}
        <p className="mt-1 text-xs text-slate-500">Estimated; prices may vary</p>
        {penalty.sheet_url && (
          <a
            href={penalty.sheet_url}
            target="_blank"
            rel="noreferrer"
            className="mt-3 inline-flex min-h-12 items-center text-sm font-semibold text-slate-700 underline"
          >
            View official sheet
          </a>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 p-4">
        <h4 className="text-sm font-semibold text-slate-800">Group estimate</h4>
        <p className="mt-1 text-sm text-slate-600">Grouping with friends can lower your cost.</p>
        <p className="mt-1 text-xs text-slate-500">
          Enter up to 4 friends’ penalty counts. Your group has a maximum of 5 people.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {counts.map((count, index) => (
            <label key={index} className="text-xs text-slate-600">
              Friend {index + 1}
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                aria-label={`Friend ${index + 1} penalty count`}
                value={count || ''}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '').slice(0, 2)
                  const nextCount = digits ? Number(digits) : 0
                  setCounts((current) => current.map((value, itemIndex) => (
                    itemIndex === index ? nextCount : value
                  )))
                }}
                className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3"
              />
            </label>
          ))}
        </div>
        {comparison && (
          <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
            <p>Combined: {comparison.combined} penalties</p>
            <p className="mt-1">Individual total: <strong>{formatPeso(comparison.individualTotal)}</strong></p>
            <p>Group total: <strong>{formatPeso(comparison.groupCost)}</strong></p>
            <p className="mt-2 font-semibold text-emerald-800">Save {formatPeso(comparison.savings)}</p>
          </div>
        )}
      </div>

      <p className="text-xs text-slate-500">
        Imported {new Date(penalty.imported_at).toLocaleString()}
      </p>
    </section>
  )
}
