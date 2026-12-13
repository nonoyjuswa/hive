import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabaseClient'
import { formatPeso } from '../utils/currency'

interface PenaltyOverviewRow {
  student_id: string
  student_number: string
  full_name: string
  absences: number
  offsets_done: number
  total_penalties: number
  estimated_cost: number
}

export default function AdminPenaltyOverview() {
  const [rows, setRows] = useState<PenaltyOverviewRow[]>([])
  const [loading, setLoading] = useState(true)
  const [authorized, setAuthorized] = useState<boolean | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [penaltiesOnly, setPenaltiesOnly] = useState(false)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('list_penalty_overview')
      if (rpcError) throw rpcError
      const response = data as unknown
      if (
        typeof response === 'object' &&
        response !== null &&
        'ok' in response &&
        response.ok === false &&
        'reason' in response &&
        response.reason === 'not_authorized'
      ) {
        setAuthorized(false)
        setRows([])
        return
      }
      if (!Array.isArray(response)) throw new Error('The penalty overview response is invalid.')
      setAuthorized(true)
      setRows(response as PenaltyOverviewRow[])
    } catch (loadError) {
      console.error('Unable to load penalty overview:', loadError)
      setAuthorized(true)
      setError('The penalty overview could not be loaded. Check your connection and account permissions, then try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void reload() }, [reload])

  const visibleRows = useMemo(() => {
    const search = query.trim().toLowerCase()
    return rows
      .filter((row) => !penaltiesOnly || row.total_penalties > 0)
      .filter((row) => !search ||
        row.full_name.toLowerCase().includes(search) ||
        row.student_number.toLowerCase().includes(search))
      .sort((a, b) => b.total_penalties - a.total_penalties || a.full_name.localeCompare(b.full_name))
  }, [penaltiesOnly, query, rows])

  if (!loading && authorized === false) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-white p-6">
          <h1 className="text-xl font-semibold text-slate-950">Penalty overview</h1>
          <p role="alert" className="mt-2 text-sm text-rose-900">You do not have access to this page.</p>
          <Link to="/admin" className="mt-4 inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Back to dashboard</Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-500">Administration</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-950">Penalty overview</h1>
          </div>
          <Link to="/admin" className="inline-flex min-h-12 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700">Back to dashboard</Link>
        </header>

        <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-52 flex-1 text-sm font-medium text-slate-700">
              Search by name or student number
              <input value={query} onChange={(event) => setQuery(event.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
            </label>
            <label className="flex min-h-12 items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={penaltiesOnly} onChange={(event) => setPenaltiesOnly(event.target.checked)} className="size-4" />
              With penalties only
            </label>
            <button type="button" onClick={() => void reload()} disabled={loading} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
              {loading ? 'Loading…' : 'Refresh'}
            </button>
          </div>

          {error && (
            <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
              <p>{error}</p>
              <button type="button" onClick={() => void reload()} disabled={loading} className="min-h-12 rounded-lg bg-white px-4 font-semibold ring-1 ring-rose-200 disabled:opacity-50">Try again</button>
            </div>
          )}

          {loading ? (
            <p role="status" className="mt-5 text-sm text-slate-600">Loading penalty overview…</p>
          ) : !error && visibleRows.length === 0 ? (
            <p className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No students match these filters.</p>
          ) : !error && (
            <>
              <div className="mt-5 hidden overflow-x-auto rounded-xl border border-slate-200 md:block">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Number</th>
                      <th className="px-4 py-3">Absences</th>
                      <th className="px-4 py-3">Offsets done</th>
                      <th className="px-4 py-3">Penalties</th>
                      <th className="px-4 py-3">Estimated cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.map((row) => (
                      <tr key={row.student_id} className="hover:bg-slate-50">
                        <td className="px-4 py-3"><Link to={`/admin/student/${row.student_id}`} className="font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2">{row.full_name}</Link></td>
                        <td className="px-4 py-3 text-slate-600">{row.student_number}</td>
                        <td className="px-4 py-3">{row.absences}</td>
                        <td className="px-4 py-3">{row.offsets_done}</td>
                        <td className="px-4 py-3 font-semibold">{row.total_penalties}</td>
                        <td className="px-4 py-3">{formatPeso(row.estimated_cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="mt-5 space-y-3 md:hidden">
                {visibleRows.map((row) => (
                  <li key={row.student_id} className="rounded-xl border border-slate-200 p-4">
                    <Link to={`/admin/student/${row.student_id}`} className="font-semibold text-slate-950 underline decoration-slate-300 underline-offset-2">{row.full_name}</Link>
                    <p className="mt-1 text-sm text-slate-500">{row.student_number}</p>
                    <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                      <div><dt className="text-xs text-slate-500">Absences</dt><dd>{row.absences}</dd></div>
                      <div><dt className="text-xs text-slate-500">Offsets done</dt><dd>{row.offsets_done}</dd></div>
                      <div><dt className="text-xs text-slate-500">Penalties</dt><dd className="font-semibold">{row.total_penalties}</dd></div>
                      <div><dt className="text-xs text-slate-500">Estimated cost</dt><dd>{formatPeso(row.estimated_cost)}</dd></div>
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
