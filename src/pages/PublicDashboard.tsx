import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ClassProgressCard } from '../components/public/ClassProgressCard'
import { SearchFilterBar } from '../components/public/SearchFilterBar'
import { StudentDetailModal } from '../components/public/StudentDetailModal'
import { StudentList } from '../components/public/StudentList'
import { usePublicSummary } from '../hooks/usePublicSummary'
import { filterStudents, type StudentStatusFilter } from '../utils/filterStudents'

export default function PublicDashboard() {
  const {
    students,
    progress,
    loading,
    error,
    lastUpdated,
    refetch,
  } = usePublicSummary()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [status, setStatus] = useState<StudentStatusFilter>('all')
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query), 200)
    return () => window.clearTimeout(timeout)
  }, [query])

  const visibleStudents = useMemo(
    () => filterStudents(students, debouncedQuery, status),
    [students, debouncedQuery, status],
  )

  const selectedStudent =
    students.find((student) => student.student_id === selectedStudentId) ?? null
  const closeModal = useCallback(() => setSelectedStudentId(null), [])

  async function refreshDashboard() {
    await refetch()
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-7 sm:px-6 sm:pt-10 lg:px-8">
        <header className="mb-7 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
              <ShieldCheck aria-hidden="true" size={17} />
              Class accountability
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Class Clearance Tracker
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
              Check your class clearance progress and find any remaining items.
            </p>
          </div>
          <div className="flex min-h-11 items-center gap-2 self-end text-xs text-slate-500 sm:text-sm">
            <span>
              {lastUpdated
                ? `Updated ${lastUpdated.toLocaleTimeString([], {
                    hour: 'numeric',
                    minute: '2-digit',
                  })}`
                : 'Checking for updates'}
            </span>
            <button
              type="button"
              onClick={() => void refreshDashboard()}
              disabled={loading}
              aria-label="Refresh class data"
              className="flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
            >
              <RefreshCw
                aria-hidden="true"
                size={17}
                className={loading ? 'animate-spin' : ''}
              />
            </button>
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void refreshDashboard()}
              className="min-h-11 rounded-lg bg-white px-4 font-semibold text-rose-900 ring-1 ring-rose-200 hover:bg-rose-100"
            >
              Try again
            </button>
          </div>
        )}

        <div className="grid gap-6">
          <ClassProgressCard progress={progress} />

          <section aria-labelledby="students-heading" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 id="students-heading" className="text-lg font-semibold text-slate-950">
                  Students
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  Showing {visibleStudents.length} of {students.length} students
                </p>
              </div>
            </div>
            <SearchFilterBar
              query={query}
              status={status}
              onQueryChange={setQuery}
              onStatusChange={setStatus}
            />
            <StudentList
              students={visibleStudents}
              loading={loading && students.length === 0}
              onSelect={setSelectedStudentId}
              triggerRef={triggerRef}
            />
          </section>
        </div>

        <footer className="mt-9 flex flex-col gap-2 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:text-sm">
          <p>Balances are visible only when you open your own record.</p>
          <Link
            to="/admin/login"
            className="inline-flex min-h-11 items-center font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950"
          >
            Officer login
          </Link>
        </footer>
      </div>

      {selectedStudent && (
        <StudentDetailModal
          key={selectedStudent.student_id}
          studentId={selectedStudent.student_id}
          student={selectedStudent}
          triggerRef={triggerRef}
          onClose={closeModal}
        />
      )}
    </main>
  )
}
