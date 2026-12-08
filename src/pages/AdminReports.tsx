import { useMemo, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useReports } from '../hooks/useReports'

type ReportsTab = 'reports' | 'reviews'

export default function AdminReports() {
  const data = useReports()
  const [tab, setTab] = useState<ReportsTab>('reports')
  const [reportStatus, setReportStatus] = useState<'open' | 'resolved'>('open')
  const [actionError, setActionError] = useState<string | null>(null)

  const average = useMemo(() => {
    if (data.reviews.length === 0) return null
    return data.reviews.reduce((sum, review) => sum + review.rating, 0) / data.reviews.length
  }, [data.reviews])

  const students = new Map(data.students.map((student) => [student.id, student]))
  const items = new Map(data.items.map((item) => [item.id, item]))
  const visibleReports = data.reports.filter((report) => report.status === reportStatus)

  async function resolve(id: string) {
    setActionError(null)
    const result = await data.resolve(id)
    if (!result.ok) setActionError(result.error)
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center px-4">
          <Link to="/admin" className="flex min-h-12 items-center gap-2 text-sm font-semibold text-slate-800">
            <ArrowLeft aria-hidden="true" size={18} /> Back to dashboard
          </Link>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-6">
        <h1 className="text-2xl font-semibold text-slate-950">Reports and reviews</h1>
        <div role="tablist" aria-label="Reports and reviews" className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-200 p-1">
          {(['reports', 'reviews'] as ReportsTab[]).map((value) => (
            <button key={value} type="button" role="tab" aria-selected={tab === value} onClick={() => setTab(value)} className={`min-h-12 rounded-lg px-4 text-sm font-semibold capitalize ${tab === value ? 'bg-white text-slate-950 shadow-sm' : 'text-slate-600'}`}>
              {value}
            </button>
          ))}
        </div>
        {data.error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{data.error}</p>}
        {actionError && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{actionError}</p>}

        {tab === 'reports' ? (
          <>
            <div className="mt-5 flex flex-wrap gap-2">
              {(['open', 'resolved'] as const).map((value) => (
                <button key={value} type="button" onClick={() => setReportStatus(value)} aria-pressed={reportStatus === value} className={`min-h-12 rounded-xl border px-4 text-sm font-semibold capitalize ${reportStatus === value ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>
                  {value} ({data.reports.filter((report) => report.status === value).length})
                </button>
              ))}
            </div>
            {data.loading ? <p className="mt-5 text-sm text-slate-500">Loading reports…</p> : visibleReports.length === 0 ? (
              <p className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">No {reportStatus} reports.</p>
            ) : (
              <div className="mt-5 space-y-3">
                {visibleReports.map((report) => {
                  const student = students.get(report.student_id)
                  return (
                    <article key={report.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h2 className="font-semibold text-slate-950">{student?.full_name ?? 'Student record unavailable'}</h2>
                          {student && <p className="mt-1 text-xs text-slate-500">Student number: {student.student_number}</p>}
                          <p className="mt-1 text-xs text-slate-500">{new Date(report.created_at).toLocaleString()}</p>
                        </div>
                        <span className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold capitalize">{report.status}</span>
                      </div>
                      {report.item_id && <p className="mt-3 text-xs text-slate-500">Item: {items.get(report.item_id)?.title ?? 'Item record unavailable'}</p>}
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{report.message}</p>
                      {report.status === 'open' && (
                        <button type="button" onClick={() => void resolve(report.id)} className="mt-4 min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">Resolve report</button>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
          </>
        ) : (
          <>
            <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-sm text-slate-500">Average rating</p>
              <p className="mt-1 text-3xl font-semibold text-slate-950">{average === null ? '—' : average.toFixed(2)}<span className="ml-1 text-base font-medium text-slate-500">/ 5</span></p>
              <p className="mt-1 text-sm text-slate-500">{data.reviews.length} review{data.reviews.length === 1 ? '' : 's'}</p>
            </section>
            {data.loading ? <p className="mt-5 text-sm text-slate-500">Loading reviews…</p> : data.reviews.length === 0 ? (
              <p className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">No reviews yet.</p>
            ) : (
              <div className="mt-5 space-y-3">
                {data.reviews.map((review) => (
                  <article key={review.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{review.rating} / 5</p>
                      <time className="text-xs text-slate-500">{new Date(review.created_at).toLocaleString()}</time>
                    </div>
                    {review.comment && <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{review.comment}</p>}
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </main>
  )
}
