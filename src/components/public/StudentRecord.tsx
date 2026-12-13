import { useState } from 'react'
import { KeyRound, RefreshCw, X } from 'lucide-react'
import type { LookupItem, SourceLink, StudentLookupResult } from '../../types/database'
import { formatPeso } from '../../utils/currency'
import { StatusBadge } from '../ui/StatusBadge'
import { PinDialog } from './PinDialog'
import { ItemStatusCapsule } from '../ui/ItemStatusCapsule'
import { StatusLegend } from '../ui/StatusLegend'
import { PenaltyBreakdown } from './PenaltyBreakdown'
import { ReportDialog } from './ReportDialog'
import { levelLabel } from '../../utils/levels'
import { amountRemaining, isPartiallyPaid } from '../../utils/payments'

interface StudentRecordProps {
  result: StudentLookupResult
  sourceLinks: SourceLink[]
  studentNumber: string
  lastName: string
  pin: string
  refreshing: boolean
  onRefresh: () => void
  onClose: () => void
}

const itemTypeLabels = {
  fee: 'Fees',
  penalty: 'Penalties',
  requirement: 'Requirements',
  other: 'Other items',
} as const

function ItemCard({ item }: { item: LookupItem }) {
  return (
    <article className="rounded-xl border border-slate-200 p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-slate-500">{item.source_label}</p>
          <h5 className="font-medium text-slate-900">{item.title}</h5>
          {item.description && <p className="mt-1 whitespace-pre-wrap text-sm leading-5 text-slate-600">{item.description}</p>}
        </div>
        <ItemStatusCapsule status={item.status} />
      </div>
      {item.item_type !== 'requirement' && (
        <div className="mt-3">
          <p className="text-sm font-semibold tabular-nums text-slate-800">
            {isPartiallyPaid(item)
              ? `Remaining: ${formatPeso(amountRemaining(item))}`
              : formatPeso(Number(item.amount))}
          </p>
          {isPartiallyPaid(item) && (
            <>
              <p className="mt-1 text-xs text-slate-600">Paid ₱{Number(item.amount_paid).toFixed(2)} of ₱{Number(item.amount).toFixed(2)}</p>
              <div
                role="progressbar"
                aria-label="Amount paid"
                aria-valuemin={0}
                aria-valuemax={Number(item.amount)}
                aria-valuenow={Number(item.amount_paid)}
                className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200"
              >
                <div className="h-full bg-emerald-600" style={{ width: `${Math.min(100, Math.max(0, Number(item.amount_paid) / Number(item.amount) * 100))}%` }}/>
              </div>
            </>
          )}
        </div>
      )}
      {item.is_system && Number(item.amount) > 0 && (
        <p className="mt-2 text-xs text-slate-500">Estimated cost from your CSS penalty tier. Actual prices may vary.</p>
      )}
      {item.due_date && <p className="mt-2 text-xs text-slate-500">Due {new Date(`${item.due_date}T00:00:00`).toLocaleDateString()}</p>}
      {item.note && <p className="mt-2 text-sm text-slate-600">{item.note}</p>}
      {item.status.key === 'complete' && (item.receipt_ref || item.paid_on || item.receipt_amount != null) && (
        <p className="mt-2 text-xs text-slate-500">
          Receipt: {[item.receipt_ref, item.paid_on, item.receipt_amount != null ? formatPeso(Number(item.receipt_amount)) : null].filter(Boolean).join(' · ')}
        </p>
      )}
      {(item.task_links.length > 0 || item.link) && (
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
          {item.task_links.map((reference) => (
            <a key={`${reference.label}-${reference.url}`} href={reference.url} target="_blank" rel="noreferrer" className="min-h-11 inline-flex items-center text-sm font-medium text-blue-800 underline">
              {reference.label}
            </a>
          ))}
          {item.link && (
            <a href={item.link} target="_blank" rel="noreferrer" className="min-h-11 inline-flex items-center text-sm font-medium text-blue-800 underline">
              Assignment reference
            </a>
          )}
        </div>
      )}
    </article>
  )
}

export function StudentRecord({
  result,
  sourceLinks,
  studentNumber,
  lastName,
  pin,
  refreshing,
  onRefresh,
  onClose,
}: StudentRecordProps) {
  const [pinOpen, setPinOpen] = useState(false)
  const [hasPin, setHasPin] = useState(result.student.has_pin)
  const [reportTarget, setReportTarget] = useState<{ itemId: string | null; title?: string } | null>(null)
  const categories = [...new Set(result.items.map((item) => item.category))]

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
        <StatusLegend statuses={result.legend} />
        {categories.map((category) => {
          const categoryItems = result.items.filter((item) => item.category === category)
          const organizations = [...new Set(categoryItems.map((item) => item.org_name ?? ''))]
          return (
            <section key={category} className="space-y-4">
              <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold text-slate-800">
                {sourceLinks.find((link) => link.category === category)?.url ? (
                  <a href={sourceLinks.find((link) => link.category === category)?.url ?? undefined} target="_blank" rel="noreferrer" className="underline">{levelLabel(category)}</a>
                ) : levelLabel(category)}
              </h3>
              {organizations.map((organization) => {
                const items = categoryItems.filter((item) => (item.org_name ?? '') === organization)
                return (
                  <section key={`${category}-${organization || 'none'}`} className="space-y-3">
                    {organization && <h4 className="text-sm font-medium text-slate-700">{organization}</h4>}
                    {(Object.keys(itemTypeLabels) as Array<keyof typeof itemTypeLabels>).map((itemType) => {
                      const grouped = items.filter((item) => item.item_type === itemType)
                      if (!grouped.length) return null
                      return (
                        <div key={itemType} className="space-y-2.5">
                          <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{itemTypeLabels[itemType]}</h5>
                          {grouped.map((item, index) => (
                            <div key={`${item.id}-${index}`}>
                              <ItemCard item={item} />
                              <button
                                type="button"
                                onClick={() => setReportTarget({ itemId: item.id ?? null, title: item.title })}
                                className="min-h-11 px-2 text-sm font-medium text-slate-700 underline"
                              >
                                Report this item
                              </button>
                            </div>
                          ))}
                        </div>
                      )
                    })}
                  </section>
                )
              })}
            </section>
          )
        })}
        {result.items.length === 0 && <p className="rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">No clearance items recorded.</p>}
        {result.penalty && <PenaltyBreakdown penalty={result.penalty} />}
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
          <button type="button" onClick={() => setReportTarget({ itemId: null })} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Report a mistake</button>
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
      {reportTarget && (
        <ReportDialog
          studentNumber={studentNumber}
          lastName={lastName}
          pin={pin}
          itemId={reportTarget.itemId}
          itemTitle={reportTarget.title}
          onClose={() => setReportTarget(null)}
        />
      )}
    </section>
  )
}
