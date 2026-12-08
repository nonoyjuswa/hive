import { useEffect, useMemo, useState } from 'react'
import { Clock3, LockKeyhole, X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import type { ClearanceItem, ClearanceStatus, Profile } from '../../types/database'
import { canEditItem } from '../../utils/permissions'
import { Toast } from './Toast'
import { useToast } from '../../hooks/useToast'

interface AssignmentPanelProps {
  assignment: ClearanceItem & { student?: { full_name: string; student_number: string } }
  statuses: ClearanceStatus[]
  profile: Profile | null
  initialStatusKey?: string
  onClose: () => void
  onSave: (id: string, value: Pick<ClearanceItem, 'status' | 'note' | 'link' | 'amount_paid' | 'receipt_ref' | 'paid_on'>) => Promise<string | null>
}

interface HistoryEntry {
  actor_name: string | null
  created_at: string
  action_summary: string
}

const historyDate = (value: string) => new Date(value).toLocaleString()

export function AssignmentPanel({
  assignment,
  statuses,
  profile,
  initialStatusKey,
  onClose,
  onSave,
}: AssignmentPanelProps) {
  const [status, setStatus] = useState(initialStatusKey ?? assignment.status)
  const [note, setNote] = useState(assignment.note ?? '')
  const [link, setLink] = useState(assignment.link ?? '')
  const [amountPaid, setAmountPaid] = useState(String(Number(assignment.amount_paid ?? 0)))
  const [receiptRef, setReceiptRef] = useState(assignment.receipt_ref ?? '')
  const [paidOn, setPaidOn] = useState(assignment.paid_on ?? '')
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [saving, setSaving] = useState(false)
  const { toast, showToast, clearToast } = useToast()

  const selectedStatus = useMemo(
    () => statuses.find((item) => item.key === status),
    [status, statuses],
  )
  const editable = canEditItem(profile, assignment)
  const linkValid = !link.trim() || /^https?:\/\/\S+$/i.test(link.trim())
  const numericAmountPaid = Number(amountPaid)
  const amountPaidValid = assignment.amount <= 0 || (
    amountPaid !== '' &&
    Number.isFinite(numericAmountPaid) &&
    numericAmountPaid >= 0 &&
    numericAmountPaid <= Number(assignment.amount)
  )

  useEffect(() => {
    let active = true
    async function loadHistory() {
      const { data, error } = await supabase.rpc('item_history', { p_item_id: assignment.id })
      if (!active) return
      if (error) {
        console.error('Unable to load assignment history:', error)
        setHistoryError('Change history is unavailable.')
      } else {
        setHistory((data ?? []) as HistoryEntry[])
      }
      setLoadingHistory(false)
    }
    void loadHistory()
    return () => { active = false }
  }, [assignment.id])

  async function save() {
    if (!editable || saving) return
    if (selectedStatus?.requires_note && !note.trim()) {
      showToast('This status requires a note.', 'error')
      return
    }
    if (!linkValid) {
      showToast('The link must begin with http:// or https://.', 'error')
      return
    }
    if (!amountPaidValid) {
      showToast(`Amount paid must be from ₱0 to ₱${Number(assignment.amount).toFixed(2)}.`, 'error')
      return
    }
    setSaving(true)
    const error = await onSave(assignment.id, {
      status,
      note: note.trim() || null,
      link: link.trim() || null,
      amount_paid: Number(assignment.amount) > 0 ? numericAmountPaid : 0,
      receipt_ref: receiptRef.trim() || null,
      paid_on: paidOn || null,
    })
    setSaving(false)
    if (error) {
      showToast(error, 'error')
      return
    }
    showToast('Assignment updated.')
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 p-0 md:items-center md:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="assignment-panel-title"
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl md:rounded-2xl"
      >
        <header className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-500">
              {assignment.student?.full_name ?? 'Student assignment'}
              {assignment.student?.student_number ? ` · ${assignment.student.student_number}` : ''}
            </p>
            <h2 id="assignment-panel-title" className="mt-1 break-words text-xl font-semibold text-slate-950">
              {assignment.title}
            </h2>
          </div>
          <button type="button" aria-label="Close assignment panel" onClick={onClose} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100">
            <X aria-hidden="true" size={19} />
          </button>
        </header>

        {!editable && (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-slate-100 p-3 text-sm text-slate-700">
            <LockKeyhole aria-hidden="true" size={16} />
            You do not have permission to edit this item.
          </p>
        )}

        <div className="mt-5 space-y-4">
          <label className="block text-sm font-semibold text-slate-800">
            Status
            <select
              value={status}
              disabled={!editable || saving}
              onChange={(event) => {
                const nextStatus = event.target.value
                if (nextStatus === 'lacking' && Number(amountPaid) === Number(assignment.amount) && Number(assignment.amount) > 0) {
                  setAmountPaid('0')
                }
                setStatus(nextStatus)
              }}
              className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base"
            >
              {statuses.map((item) => (
                <option key={item.id} value={item.key}>{item.name}</option>
              ))}
            </select>
            {selectedStatus && <span className="mt-1 block font-normal text-slate-500">{selectedStatus.definition}</span>}
          </label>

          {Number(assignment.amount) > 0 && (
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <label className="block text-sm font-semibold text-slate-800">
                Amount paid so far (₱)
                <input
                  type="number"
                  min={0}
                  max={Number(assignment.amount)}
                  step="0.01"
                  value={amountPaid}
                  disabled={!editable || saving}
                  onChange={(event) => setAmountPaid(event.target.value)}
                  className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base"
                />
              </label>
              {!amountPaidValid && <p className="text-sm text-rose-700">Enter an amount from 0 to {Number(assignment.amount).toFixed(2)}.</p>}
              {status === 'lacking' && amountPaidValid && numericAmountPaid === Number(assignment.amount) && (
                <p className="text-sm text-emerald-700">This will mark the item Complete.</p>
              )}
              <p className="text-sm font-semibold text-slate-800">
                Remaining: ₱{Math.max(Number(assignment.amount) - (numericAmountPaid || 0), 0).toFixed(2)}
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm font-semibold text-slate-800">Receipt no.
                  <input type="text" maxLength={100} value={receiptRef} disabled={!editable || saving} onChange={(event) => setReceiptRef(event.target.value)} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base"/>
                </label>
                <label className="block text-sm font-semibold text-slate-800">Date paid
                  <input type="date" value={paidOn} disabled={!editable || saving} onChange={(event) => setPaidOn(event.target.value)} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base"/>
                </label>
              </div>
            </div>
          )}

          <label className="block text-sm font-semibold text-slate-800">
            Note {selectedStatus?.requires_note ? '(required)' : '(optional)'}
            <textarea
              rows={3}
              maxLength={300}
              value={note}
              disabled={!editable || saving}
              onChange={(event) => setNote(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
            />
            <span className="mt-1 block text-right text-xs font-normal text-slate-500">{note.length}/300</span>
          </label>

          <label className="block text-sm font-semibold text-slate-800">
            Reference link (optional)
            <input
              type="url"
              inputMode="url"
              value={link}
              disabled={!editable || saving}
              onChange={(event) => setLink(event.target.value)}
              placeholder="https://"
              className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base"
            />
          </label>
        </div>

        <section className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock3 aria-hidden="true" size={16} /> Change history
          </h3>
          {loadingHistory ? (
            <p className="mt-3 text-sm text-slate-500">Loading history…</p>
          ) : historyError ? (
            <p role="alert" className="mt-3 text-sm text-rose-800">{historyError}</p>
          ) : history.length ? (
            <ol className="mt-3 space-y-3">
              {history.map((entry, index) => (
                <li key={`${entry.created_at}-${index}`} className="border-l-2 border-slate-200 pl-3">
                  <p className="text-sm text-slate-800">{entry.action_summary}</p>
                  <p className="mt-0.5 text-xs text-slate-500">{entry.actor_name ?? 'System'} · {historyDate(entry.created_at)}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm text-slate-500">No changes recorded.</p>
          )}
        </section>

        <footer className="mt-6 flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Close</button>
          {editable && (
            <button type="button" disabled={saving || !linkValid || !amountPaidValid} onClick={() => void save()} className="min-h-12 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white disabled:opacity-60">
              {saving ? 'Saving…' : 'Save assignment'}
            </button>
          )}
        </footer>
      </section>
      <Toast toast={toast} onDismiss={clearToast} />
    </div>
  )
}
