import { useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'

interface PinDialogProps {
  studentNumber: string
  lastName: string
  hasPin: boolean
  onClose: () => void
  onChanged: (hasPin: boolean) => void
}

export function PinDialog({
  studentNumber,
  lastName,
  hasPin,
  onClose,
  onChanged,
}: PinDialogProps) {
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [removePin, setRemovePin] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    setSaving(true)
    const { data, error: rpcError } = await supabase.rpc('set_student_pin', {
      p_student_number: studentNumber,
      p_last_name: lastName,
      p_current_pin: hasPin ? currentPin : null,
      p_new_pin: removePin ? null : newPin,
    })
    setSaving(false)
    if (rpcError) {
      console.error('Unable to update PIN:', rpcError)
      setError('The PIN could not be updated.')
      return
    }
    const response = data as { ok: boolean; reason?: string } | null
    if (!response?.ok) {
      setError(
        response?.reason === 'bad_pin'
          ? 'That current PIN is incorrect.'
          : response?.reason === 'invalid_pin'
            ? 'Use 4 to 8 digits.'
            : 'The PIN could not be updated.',
      )
      return
    }
    onChanged(!removePin)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 sm:items-center sm:p-6">
      <section role="dialog" aria-modal="true" aria-labelledby="pin-dialog-title" className="w-full max-w-md rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="pin-dialog-title" className="text-lg font-semibold text-slate-950">
              {hasPin ? 'Change or remove PIN' : 'Set a PIN'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">If you forget it, ask the Mayor.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close PIN dialog" className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100">
            <X aria-hidden="true" size={20} />
          </button>
        </div>
        <form onSubmit={submit} className="mt-5 space-y-4">
          {hasPin && (
            <label className="block text-sm font-semibold text-slate-800">
              Current PIN
              <input required type="password" inputMode="numeric" pattern="[0-9]{4,8}" value={currentPin} onChange={(event) => setCurrentPin(event.target.value)} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3" />
            </label>
          )}
          {hasPin && (
            <label className="flex min-h-12 items-center gap-3 text-sm font-medium">
              <input type="checkbox" checked={removePin} onChange={(event) => setRemovePin(event.target.checked)} className="size-5" />
              Remove my PIN
            </label>
          )}
          {!removePin && (
            <label className="block text-sm font-semibold text-slate-800">
              New PIN
              <input required type="password" inputMode="numeric" pattern="[0-9]{4,8}" value={newPin} onChange={(event) => setNewPin(event.target.value)} className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3" />
            </label>
          )}
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
          <button disabled={saving} type="submit" className="min-h-12 w-full rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? 'Saving…' : removePin ? 'Remove PIN' : hasPin ? 'Change PIN' : 'Set PIN'}
          </button>
        </form>
      </section>
    </div>
  )
}
