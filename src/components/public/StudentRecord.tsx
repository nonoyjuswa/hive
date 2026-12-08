import { useState } from 'react'
import { Check, KeyRound, RefreshCw, X } from 'lucide-react'
import type { LookupItem, StudentLookupResult } from '../../types/database'
import { formatPeso } from '../../utils/currency'
import { StatusBadge } from '../ui/StatusBadge'
import { PinDialog } from './PinDialog'

interface StudentRecordProps {
  result: StudentLookupResult
  studentNumber: string
  lastName: string
  refreshing: boolean
  onRefresh: () => void
  onClose: () => void
}

const itemTypeLabels = {
  fee: 'Fees',
  penalty: 'Penalties',
  requirement: 'Requirements',
} as const

function ItemCard({ item }: { item: LookupItem }) {
  const label = item.item_type === 'requirement'
    ? item.is_settled ? 'Done' : 'Missing'
    : item.is_settled ? 'Paid' : 'Unpaid'

  return (
    <article className="rounded-xl border border-slate-200 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h5 className="font-medium text-slate-900">{item.title}</h5>
          {item.description && <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-600">{item.description}</p>}
        </div>
        <span className={`inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${item.is_settled ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
          {item.is_settled && <Check aria-hidden="true" size={13} />}
          {label}
        </span>
      </div>
      {item.item_type !== 'requirement' && (
        <p className="mt-3 text-sm font-semibold tabular-nums text-slate-800">{formatPeso(Number(item.amount))}</p>
      )}
    </article>
  )
}

export function StudentRecord({
  result,
  studentNumber,
  lastName,
  refreshing,
  onRefresh,
  onClose,
}: StudentRecordProps) {
  const [pinOpen, setPinOpen] = useState(false)
  const [hasPin, setHasPin] = useState(result.student.has_pin)
  const organizations = new Map<string, LookupItem[]>()

  result.items.forEach((item) => {
    const name = item.org_name ?? 'Class clearance'
    organizations.set(name, [...(organizations.get(name) ?? []), item])
  })

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 p-5 sm:p-6">
        <div>
          <h2 className="text-xl font-semibold text-slate-950">{result.student.full_name}</h2>
          <p className="mt-1 text-sm text-slate-500">Student ID: {result.student.student_number}</p>
          <div className="mt-3"><StatusBadge status={result.student.status} /></div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close student record" className="flex size-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
          <X aria-hidden="true" size={20} />
        </button>
      </header>
      <div className="space-y-5 p-5 sm:p-6">
        <div className="rounded-2xl bg-slate-950 p-5 text-white">
          <p className="text-sm font-medium text-slate-300">Total Balance Due</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{formatPeso(Number(result.total_balance_due))}</p>
        </div>
        {[...organizations.entries()].map(([organization, items]) => (
          <section key={organization} className="space-y-4">
            <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold text-slate-800">{organization}</h3>
            {(Object.keys(itemTypeLabels) as Array<keyof typeof itemTypeLabels>).map((itemType) => {
              const grouped = items.filter((item) => item.item_type === itemType)
              if (!grouped.length) return null
              return (
                <div key={itemType} className="space-y-2.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{itemTypeLabels[itemType]}</h4>
                  {grouped.map((item, index) => <ItemCard key={`${item.title}-${index}`} item={item} />)}
                </div>
              )
            })}
          </section>
        ))}
        {result.items.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">No clearance items recorded.</p>}
        <p className="text-xs text-slate-500">
          Last updated {result.last_updated ? new Date(result.last_updated).toLocaleString() : 'Not available'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={refreshing} onClick={onRefresh} className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-60">
            <RefreshCw aria-hidden="true" size={16} className={refreshing ? 'animate-spin' : ''} /> Refresh
          </button>
          <button type="button" onClick={() => setPinOpen(true)} className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">
            <KeyRound aria-hidden="true" size={16} /> {hasPin ? 'Change or remove PIN' : 'Set PIN'}
          </button>
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">Close</button>
        </div>
      </div>
      {pinOpen && (
        <PinDialog
          studentNumber={studentNumber}
          lastName={lastName}
          hasPin={hasPin}
          onClose={() => setPinOpen(false)}
          onChanged={(next) => {
            setHasPin(next)
            setPinOpen(false)
          }}
        />
      )}
    </section>
  )
}
