import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ClassProgressCard } from '../components/public/ClassProgressCard'
import { LookupForm } from '../components/public/LookupForm'
import { PrivacyNotice } from '../components/public/PrivacyNotice'
import { StudentRecord } from '../components/public/StudentRecord'
import { CSS_OFFICIAL_URL, CCISC_OFFICIAL_URL } from '../config/links'
import { useClassProgress } from '../hooks/useClassProgress'
import { useStudentLookup } from '../hooks/useStudentLookup'
import { ReviewForm } from '../components/public/ReviewForm'

export default function PublicDashboard() {
  const classProgress = useClassProgress()
  const lookup = useStudentLookup()

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-7 sm:px-6 sm:pt-10 lg:px-8">
        <header className="mb-7">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">
              <ShieldCheck aria-hidden="true" size={17} />
              Private class clearance lookup
            </div>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Class Clearance Tracker
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
              Enter your student number and last name to view your own clearance record.
            </p>
          </div>
        </header>
        {classProgress.error && <p role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{classProgress.error}</p>}

        <div className="grid gap-5">
          <ClassProgressCard progress={classProgress.progress} />
          {lookup.state === 'success' && lookup.result ? (
            <StudentRecord
              result={lookup.result}
              studentNumber={lookup.studentNumber}
              lastName={lookup.lastName}
              pin={lookup.pin}
              refreshing={false}
              onRefresh={() => void lookup.refresh()}
              onClose={lookup.clear}
            />
          ) : (
            <LookupForm
              state={lookup.state}
              error={lookup.error}
              initialNumber={lookup.studentNumber}
              initialLastName={lookup.lastName}
              initialPin={lookup.pin}
              onSubmit={lookup.lookup}
              onCancelPin={lookup.clear}
            />
          )}
          <PrivacyNotice />
          {(CSS_OFFICIAL_URL || CCISC_OFFICIAL_URL) && (
            <nav aria-label="Official organization links" className="flex flex-wrap gap-2">
              {CSS_OFFICIAL_URL && <a href={CSS_OFFICIAL_URL} target="_blank" rel="noreferrer" className="min-h-12 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">CSS official page</a>}
              {CCISC_OFFICIAL_URL && <a href={CCISC_OFFICIAL_URL} target="_blank" rel="noreferrer" className="min-h-12 rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">CCISC official page</a>}
            </nav>
          )}
        </div>

        <footer className="mt-9 flex flex-col gap-2 border-t border-slate-200 pt-5 text-xs leading-5 text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:text-sm">
          <div className="space-y-4 sm:max-w-xl">
            <p>Data from CSS and CCISC official lists</p>
            <ReviewForm />
          </div>
          <Link
            to="/admin/login"
            className="inline-flex min-h-11 items-center font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 hover:text-slate-950"
          >
            Officer login
          </Link>
        </footer>
      </div>
    </main>
  )
}
