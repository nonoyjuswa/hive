import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'

interface ReportDialogProps {
  studentNumber: string
  lastName: string
  pin: string
  itemId: string | null
  itemTitle?: string
  onClose: () => void
}

export function ReportDialog({
  studentNumber,
  lastName,
  pin,
  itemId,
  itemTitle,
  onClose,
}: ReportDialogProps) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [sent, setSent] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    const { data, error: rpcError } = await supabase.rpc('submit_mistake_report', {
      p_student_number: studentNumber,
      p_last_name: lastName,
      p_pin: pin || null,
      p_item_id: itemId,
      p_message: message.trim(),
    })
    setSaving(false)
    if (rpcError) {
      console.error('Unable to submit mistake report:', rpcError)
      setError('Your report could not be sent. Please try again.')
      return
    }
    const result = data as { ok?: boolean; reason?: string } | null
    if (!result?.ok) {
      setError(
        result?.reason === 'too_many_open'
          ? 'You have reached the limit of five open reports. Please wait for them to be reviewed.'
          : result?.reason === 'invalid_message'
            ? 'Your message must be 5 to 500 characters.'
            : result?.reason === 'invalid_item'
              ? 'This item could not be matched to your record. Refresh your lookup and try again.'
            : 'We could not verify your record. Look it up again and retry.',
      )
      return
    }
    setSent(true)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="report-dialog-title" className="w-full max-w-lg rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="report-dialog-title" className="text-lg font-semibold text-slate-950">Report a mistake</h2>
            <p className="mt-1 text-sm text-slate-600">{itemTitle ? `Regarding: ${itemTitle}` : 'Tell us what should be corrected.'}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close report dialog" className="flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-slate-100"><X aria-hidden="true" size={19} /></button>
        </div>
        {sent ? (
          <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            Your report was sent to the Mayor for review.
            <button type="button" onClick={onClose} className="ml-3 min-h-11 font-semibold underline">Close</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <label className="block text-sm font-semibold text-slate-800">
              What is incorrect?
              <textarea required minLength={5} maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} rows={5} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 font-normal" />
              <span className="mt-1 block text-xs font-normal text-slate-500">{message.length}/500</span>
            </label>
            {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
            <button type="submit" disabled={saving} className="min-h-12 w-full rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Sending…' : 'Send report'}</button>
          </form>
        )}
      </section>
    </div>
  )
}
