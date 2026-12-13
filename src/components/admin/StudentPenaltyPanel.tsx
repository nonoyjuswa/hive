import { useState } from 'react'
import { usePenaltyDetail } from '../../hooks/usePenaltyDetail'
import { formatPeso } from '../../utils/currency'

export function StudentPenaltyPanel({ studentId }: { studentId: string }) {
  const { detail, loading, error, reload } = usePenaltyDetail(studentId)
  const [absencesOnly, setAbsencesOnly] = useState(true)

  if (loading) {
    return <section aria-busy="true" className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">Loading penalty details…</section>
  }
  if (error) {
    return (
      <section className="rounded-2xl border border-rose-200 bg-white p-5">
        <p role="alert" className="text-sm text-rose-900">{error}</p>
        <button type="button" onClick={() => void reload()} className="mt-3 min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Try again</button>
      </section>
    )
  }
  if (!detail || !detail.ok) return null
  if (!detail.has_record) {
    return (
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold text-slate-950">CSS penalty breakdown</h2>
        <p className="mt-2 text-sm text-slate-600">No penalty record imported for this student.</p>
      </section>
    )
  }

  const attendance = absencesOnly
    ? detail.attendance.filter((column) => column.value === 1)
    : detail.attendance

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-950">CSS penalty breakdown</h2>
          <p className="mt-1 text-sm font-medium text-slate-800">
            Absences {detail.absences} - offsets {detail.offsets_done} = {detail.total_penalties} penalties
          </p>
        </div>
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-900">
          Estimated cost {formatPeso(detail.estimated_cost)}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {detail.events.map((event) => (
          <span key={event.key} className="rounded-full bg-slate-100 px-3 py-2 text-sm text-slate-800">
            {event.label}: {event.absences} absent
          </span>
        ))}
      </div>

      <div>
        <label className="flex min-h-12 items-center gap-2 text-sm font-medium text-slate-700">
          <input type="checkbox" checked={absencesOnly} onChange={(event) => setAbsencesOnly(event.target.checked)} className="size-4" />
          Show absences only
        </label>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {attendance.length > 0 ? attendance.map((column) => (
            <li key={column.key} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <span className="text-sm text-slate-800">{column.label}</span>
              <span className={`rounded-full px-3 py-1 text-xs font-semibold ${column.value === 1 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'}`}>
                {column.value === 1 ? 'Absent' : 'Present'}
              </span>
            </li>
          )) : (
            <li className="px-3 py-3 text-sm text-slate-500">{absencesOnly ? 'No absences recorded.' : 'No active attendance columns.'}</li>
          )}
        </ul>
      </div>

      {detail.offsets.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-800">Offsets</h3>
          <ul className="mt-2 space-y-2">
            {detail.offsets.map((offset) => (
              <li key={offset.key} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2.5 text-sm">
                <span>{offset.label}</span>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${offset.done ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'}`}>
                  {offset.done ? 'Done' : 'Not done'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className="border-t border-slate-100 pt-3 text-xs text-slate-500">
        <p>Imported {detail.imported_at ? new Date(detail.imported_at).toLocaleString() : 'date unavailable'}</p>
        {detail.source_filename && <p className="mt-1 break-all">Source file: {detail.source_filename}</p>}
        {detail.sheet_url && (
          <a href={detail.sheet_url} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-12 items-center font-semibold text-slate-700 underline">
            View official sheet
          </a>
        )}
      </footer>
    </section>
  )
}
