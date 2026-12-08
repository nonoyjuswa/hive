import { useEffect, useState } from 'react'
import { CSS_PENALTY_SHEET_URL } from '../../config/links'
import { usePenaltyTiers } from '../../hooks/usePenaltyTiers'
import type { PenaltyTier, StudentPenalty } from '../../types/database'
import { formatPeso } from '../../utils/currency'
import { findTier, groupComparison, tierCost } from '../../utils/penalty'

export function PenaltyBreakdown({ penalty }: { penalty: StudentPenalty }) {
  const { load } = usePenaltyTiers()
  const [tiers, setTiers] = useState<PenaltyTier[]>([])
  const [open, setOpen] = useState(false)
  const [counts, setCounts] = useState([0, 0, 0, 0])

  useEffect(() => {
    void load().then(setTiers).catch((error) => console.error('Unable to load penalty tiers:', error))
  }, [load])

  if (penalty.total_penalties === 0) {
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
        <h3 className="font-semibold text-emerald-950">No penalties</h3>
        <p className="mt-1 text-sm text-emerald-900">No penalties. Nothing to buy.</p>
      </section>
    )
  }

  const individualTier = findTier(tiers, 'individual', penalty.total_penalties)
  const offsets = Number(penalty.voting_done) + Number(penalty.designs_prep_done) + Number(penalty.designs_setup_done)
  const comparison = groupComparison(tiers, [penalty.total_penalties, ...counts.filter((count) => count > 0)])

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="text-lg font-semibold text-slate-950">CSS penalty breakdown</h3>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <div className="rounded-xl bg-slate-50 p-3"><span className="block text-xs text-slate-500">U-Week</span><strong>{penalty.u_week}</strong></div>
        <div className="rounded-xl bg-slate-50 p-3"><span className="block text-xs text-slate-500">General Assembly</span><strong>{penalty.general_assembly}</strong></div>
        <div className="rounded-xl bg-slate-50 p-3"><span className="block text-xs text-slate-500">Alt+Tab</span><strong>{penalty.alt_tab}</strong></div>
      </div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        {[
          ['Voting', penalty.voting_done],
          ['Design prep', penalty.designs_prep_done],
          ['Design setup', penalty.designs_setup_done],
        ].map(([label, done]) => (
          <div key={String(label)} className={`rounded-xl p-3 ${done ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50 text-slate-700'}`}>
            <span className="block text-xs">{String(label)}</span><strong>{done ? 'Done' : 'Not done'}</strong>
          </div>
        ))}
      </div>
      <p className="text-sm font-medium text-slate-800">
        Absences {penalty.absences} - offsets {offsets} = {penalty.total_penalties} penalties
      </p>

      <div className="rounded-xl border border-slate-200 p-4">
        <p className="text-sm font-semibold text-slate-800">Individual tier</p>
        <ul className="mt-3 space-y-2 text-sm">
          {(individualTier?.items ?? []).map((item) => (
            <li key={item.sort} className="flex justify-between gap-3">
              <span>{item.qty} × {item.item_name}{item.detail ? ` — ${item.detail}` : ''}</span>
              <strong className="shrink-0 tabular-nums">{formatPeso(item.qty * item.unit_price)}</strong>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-right text-lg font-semibold">{formatPeso(tierCost(individualTier))}</p>
        <p className="mt-1 text-xs text-slate-500">Estimated; prices may vary</p>
        {CSS_PENALTY_SHEET_URL && (
          <a href={CSS_PENALTY_SHEET_URL} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-12 items-center text-sm font-semibold text-slate-700 underline">View official sheet</a>
        )}
      </div>

      <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="rounded-xl border border-slate-200">
        <summary className="min-h-12 cursor-pointer px-4 py-3 text-sm font-semibold">Team up to save</summary>
        <div className="border-t border-slate-200 p-4">
          <p className="text-xs text-slate-500">Enter up to 4 friends’ penalty counts. The group limit is 5 people and 3 combined penalties.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {counts.map((count, index) => (
              <label key={index} className="text-xs text-slate-600">Friend {index + 1}
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  value={count || ''}
                  onChange={(event) => setCounts((current) => current.map((value, itemIndex) =>
                    itemIndex === index ? Math.max(0, Number(event.target.value || 0)) : value,
                  ))}
                  className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3"
                />
              </label>
            ))}
          </div>
          {comparison ? (
            <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
              <p>Combined: {comparison.combined} penalties</p>
              <p className="mt-1">Individual total: <strong>{formatPeso(comparison.individualTotal)}</strong></p>
              <p>Group total: <strong>{formatPeso(comparison.groupCost)}</strong></p>
              <p className="mt-2 font-semibold text-emerald-800">Save {formatPeso(comparison.savings)}</p>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-600">A group total needs at least 3 combined penalties.</p>
          )}
        </div>
      </details>
    </section>
  )
}
