import { useEffect, useState } from 'react'
import { usePenaltyTiers } from '../../hooks/usePenaltyTiers'
import type { PenaltyTier, StudentPenalty } from '../../types/database'
import { formatPeso } from '../../utils/currency'
import { findTier, groupGuide, individualCost, tierCost } from '../../utils/penalty'

export function PenaltyBreakdown({ penalty }: { penalty: StudentPenalty }) {
  const { load } = usePenaltyTiers()
  const [tiers, setTiers] = useState<PenaltyTier[]>([])

  useEffect(() => {
    void load().then(setTiers).catch((error) => console.error('Unable to load penalty tiers:', error))
  }, [load])

  const individualTier = findTier(tiers, 'individual', penalty.total_penalties)
  const offsets = penalty.offsets.filter((offset) => offset.done).length
  const guide = groupGuide(tiers, penalty.total_penalties)

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-lg font-semibold text-slate-950">CSS penalty breakdown</h3>

      <div className="grid gap-2 sm:grid-cols-3">
        {penalty.events.map((event) => (
          <div key={event.key} className="rounded-xl bg-slate-50 p-3 text-sm">
            <span className="block text-xs text-slate-500">{event.label}</span>
            <strong>{event.absences} absent</strong>
            <span className="mt-1 block text-xs text-slate-600">
              {event.session_count} attendance checks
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
            <p className="mt-1 text-right text-xs text-slate-500">Added to your balance as an estimated cost.</p>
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

      {guide.length > 0 && (
        <div className="rounded-xl border border-slate-200 p-4">
          <h4 className="text-sm font-semibold text-slate-800">Group savings guide</h4>
          <p className="mt-1 text-sm text-slate-600">
            If you group with classmates who have about the same number of penalties as you, you can split one bigger set and save.
          </p>
          <ul className="mt-3 space-y-2">
            {guide.map((row) => {
              const perPersonSaving = individualCost(tiers, penalty.total_penalties) - row.perPerson
              return (
                <li key={row.size} className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p className="font-semibold">{row.size} people · Group total {formatPeso(row.groupCost)}</p>
                  <p className="mt-1">Your share: {formatPeso(row.perPerson)}</p>
                  <p className="mt-1 text-emerald-800">Save {formatPeso(row.savings)} in total ({formatPeso(perPersonSaving)} each)</p>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 text-xs text-slate-500">Estimates only. Group total is paid by the whole group together; maximum 5 people.</p>
        </div>
      )}

      <p className="text-xs text-slate-500">
        Imported {new Date(penalty.imported_at).toLocaleString()}
      </p>
    </section>
  )
}
