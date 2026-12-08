import { useEffect, useState, type FormEvent } from 'react'
import type { LookupState } from '../../hooks/useStudentLookup'

interface LookupFormProps {
  state: LookupState
  error: string | null
  initialNumber: string
  initialLastName: string
  initialPin: string
  onSubmit: (studentNumber: string, lastName: string, pin: string) => Promise<void>
  onCancelPin: () => void
}

export function LookupForm({
  state,
  error,
  initialNumber,
  initialLastName,
  initialPin,
  onSubmit,
  onCancelPin,
}: LookupFormProps) {
  const [studentNumber, setStudentNumber] = useState(initialNumber)
  const [lastName, setLastName] = useState(initialLastName)
  const [pin, setPin] = useState(initialPin)

  useEffect(() => {
    setStudentNumber(initialNumber)
    setLastName(initialLastName)
    setPin(initialPin)
  }, [initialNumber, initialLastName, initialPin])

  function submit(event: FormEvent) {
    event.preventDefault()
    void onSubmit(studentNumber.trim(), lastName.trim(), pin)
  }

  const needsPin = state === 'needs_pin'

  return (
    <form onSubmit={submit} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold text-slate-950">Find your record</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-semibold text-slate-800">
          Student number
          <input
            required
            value={studentNumber}
            onChange={(event) => setStudentNumber(event.target.value)}
            autoComplete="off"
            className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-slate-950 focus:ring-4 focus:ring-slate-200"
          />
        </label>
        <label className="block text-sm font-semibold text-slate-800">
          Last name
          <input
            required
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            autoComplete="off"
            className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-slate-950 focus:ring-4 focus:ring-slate-200"
          />
        </label>
      </div>
      {needsPin && (
        <label className="mt-4 block text-sm font-semibold text-slate-800">
          PIN
          <input
            required
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4,8}"
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            autoComplete="off"
            className="mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-slate-950 focus:ring-4 focus:ring-slate-200"
          />
        </label>
      )}
      {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={state === 'loading'}
          className="min-h-12 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60"
        >
          {state === 'loading' ? 'Looking up…' : needsPin ? 'Unlock record' : 'View my record'}
        </button>
        {needsPin && (
          <button type="button" onClick={onCancelPin} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
