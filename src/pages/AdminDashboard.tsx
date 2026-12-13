import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, LogOut, RefreshCw, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Toast } from '../components/admin/Toast'
import { SearchFilterBar } from '../components/public/SearchFilterBar'
import { StatusBadge } from '../components/ui/StatusBadge'
import { ItemStatusCapsule } from '../components/ui/ItemStatusCapsule'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabaseClient'
import type {
  ClearanceItem,
  Organization,
  PublicStudentSummary,
  Student,
  StatusColor,
} from '../types/database'
import { formatPeso } from '../utils/currency'
import { describePermissions } from '../utils/permissions'
import { filterStudents, type StudentStatusFilter } from '../utils/filterStudents'
import { useToast } from '../hooks/useToast'
import { calculateStudentStatus } from '../utils/status'
import { amountRemaining } from '../utils/payments'

interface AdminStudentSummary extends PublicStudentSummary {
  total_balance_due: number
}

interface FollowUpStatusCount {
  id: string
  key: string
  name: string
  color: StatusColor
  count: number
}

async function fetchAdminDashboardData() {
  // These authenticated reads are protected by the database's RLS policies.
  const [studentResult, itemResult, organizationResult, statusResult] = await Promise.all([
    supabase
      .from('students')
      .select('id, student_number, full_name, is_active, created_at')
      .eq('is_active', true)
      .order('full_name', { ascending: true }),
    supabase
      .from('clearance_items')
      .select('student_id, item_type, amount, amount_paid, is_settled, status_id, status'),
    supabase
      .from('organizations')
      .select('id, name, created_at')
      .order('name', { ascending: true }),
    supabase.from('statuses').select('id,key,name,color').eq('is_active', true).eq('needs_follow_up', true).order('sort'),
  ])

  if (studentResult.error) throw studentResult.error
  if (itemResult.error) throw itemResult.error
  if (organizationResult.error) throw organizationResult.error
  if (statusResult.error) throw statusResult.error

  const activeStudents = (studentResult.data ?? []) as Student[]
  const items = (itemResult.data ?? []) as Pick<
    ClearanceItem,
    'student_id' | 'item_type' | 'amount' | 'amount_paid' | 'is_settled' | 'status_id' | 'status'
  >[]
  const followUpStatuses: FollowUpStatusCount[] = (statusResult.data ?? []).map((status) => ({
    ...status,
    count: items.filter((item) => item.status_id === status.id).length,
  }))
  const itemsByStudent = new Map<string, typeof items>()
  for (const item of items) {
    const studentItems = itemsByStudent.get(item.student_id) ?? []
    studentItems.push(item)
    itemsByStudent.set(item.student_id, studentItems)
  }

  return {
    organizations: (organizationResult.data ?? []) as Organization[],
    followUpStatuses,
    students: activeStudents.map((student) => {
      const studentItems = itemsByStudent.get(student.id) ?? []
      const itemsRemaining = studentItems.filter(
        (item) => !item.is_settled,
      ).length
      const totalBalanceDue = studentItems
        .filter((item) => item.status === 'lacking')
        .reduce((sum, item) => sum + amountRemaining(item), 0)

      return {
        student_id: student.id,
        student_number: student.student_number,
        full_name: student.full_name,
        status: calculateStudentStatus(itemsRemaining),
        items_remaining: itemsRemaining,
        total_balance_due: totalBalanceDue,
      }
    }),
  }
}

export default function AdminDashboard() {
  const { profile, isOfficer, isMayor, signOut } = useAuth()
  const navigate = useNavigate()
  const { toast, showToast, clearToast } = useToast()
  const [students, setStudents] = useState<AdminStudentSummary[]>([])
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [followUpStatuses, setFollowUpStatuses] = useState<FollowUpStatusCount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<StudentStatusFilter>('all')

  const loadStudents = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchAdminDashboardData()
      setOrganizations(result.organizations)
      setFollowUpStatuses(result.followUpStatuses)
      setStudents(result.students)
    } catch (caughtError) {
      console.error('Unable to load admin dashboard students:', caughtError)
      setError(
        'We couldn’t load the student list. Check your connection and account permissions, then try again.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadInitialStudents() {
      try {
        const result = await fetchAdminDashboardData()
        if (cancelled) return
        setOrganizations(result.organizations)
        setFollowUpStatuses(result.followUpStatuses)
        setStudents(result.students)
      } catch (caughtError) {
        console.error('Unable to load admin dashboard students:', caughtError)
        if (!cancelled) {
          setError(
            'We couldn’t load the student list. Check your connection and account permissions, then try again.',
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadInitialStudents()
    return () => {
      cancelled = true
    }
  }, [])

  const visibleStudents = useMemo(
    () => filterStudents(students, query, status),
    [students, query, status],
  )

  async function handleSignOut() {
    const signOutError = await signOut()
    if (signOutError) {
      showToast(signOutError, 'error')
      return
    }
    navigate('/admin/login', { replace: true })
  }

  const permissionDescription = describePermissions(profile, organizations)
  const followUpCount = followUpStatuses.reduce((total, status) => total + status.count, 0)

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/admin" className="flex min-h-11 items-center gap-2 font-semibold text-slate-950">
            <ShieldCheck aria-hidden="true" size={20} />
            Class Clearance Tracker
          </Link>
          <div className="flex items-center gap-2">
            <span className="max-w-36 truncate text-sm text-slate-600 sm:max-w-none">
              {profile?.full_name || 'Administrator'}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              {profile?.role === 'mayor' ? 'Mayor' : 'Officer'}
            </span>
            <button
              type="button"
              aria-label="Sign out"
              onClick={() => void handleSignOut()}
              className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut aria-hidden="true" size={16} />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <nav aria-label="Admin sections" className="overflow-x-auto border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-w-max max-w-7xl gap-2 px-4 py-2 sm:px-6 lg:px-8">
          <Link to="/admin" className="min-h-12 rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-800">Students list</Link>
          <Link to="/admin/tasks" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Tasks</Link>
          <Link to="/admin/followup" className="flex min-h-12 items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Follow-up<span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs tabular-nums text-amber-900">{followUpCount}</span></Link>
          <Link to="/admin/penalty-overview" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Penalties</Link>
          {isMayor && <>
            <Link to="/admin/students" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Manage Students</Link>
            <Link to="/admin/organizations" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Organizations</Link>
            <Link to="/admin/officers" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Officers</Link>
            <Link to="/admin/activity" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Activity</Link>
            <Link to="/admin/reports" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Reports</Link>
            <Link to="/admin/penalties" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">CSS penalties</Link>
            <Link to="/admin/data" className="min-h-12 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50">Import / Export</Link>
          </>}
        </div>
      </nav>

      <div className="mx-auto w-full max-w-7xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-500">Administration</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">
              Class dashboard
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void loadStudents()}
            disabled={loading}
            className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw
              aria-hidden="true"
              size={16}
              className={loading ? 'animate-spin' : ''}
            />
            Refresh
          </button>
        </div>

        {isOfficer && (
          <section className="mb-6 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-indigo-950">
              Your assigned scopes
            </h2>
            <ul className="mt-2 space-y-1 text-sm leading-5 text-indigo-900">
              {permissionDescription.map((description) => (
                <li key={description}>{description}</li>
              ))}
            </ul>
          </section>
        )}

        {error && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"
          >
            <p>{error}</p>
            <button
              type="button"
              onClick={() => void loadStudents()}
              className="min-h-12 rounded-lg bg-white px-4 font-semibold ring-1 ring-rose-200 hover:bg-rose-100"
            >
              Try again
            </button>
          </div>
        )}

        {followUpStatuses.filter((status) => status.count > 0).length > 0 && (
          <section aria-label="Follow-up status counts" className="mb-6">
            <h2 className="mb-3 text-sm font-semibold text-slate-800">Follow-up by status</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {followUpStatuses.filter((status) => status.count > 0).map((status) => (
                <Link key={status.id} to={`/admin/followup?status=${encodeURIComponent(status.id)}`} className="flex min-h-20 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-slate-400">
                  <ItemStatusCapsule status={status}/>
                  <span className="text-xl font-semibold tabular-nums text-slate-950">{status.count}</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="admin-students-title" className="space-y-4">
          <div>
            <h2 id="admin-students-title" className="text-lg font-semibold text-slate-950">
              Active students
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Showing {visibleStudents.length} of {students.length} students
            </p>
          </div>
          <SearchFilterBar
            query={query}
            status={status}
            onQueryChange={setQuery}
            onStatusChange={setStatus}
          />

          {loading && students.length === 0 ? (
            <div aria-label="Loading students" className="space-y-3">
              {Array.from({ length: 5 }, (_, index) => (
                <div key={index} className="h-20 animate-pulse rounded-xl bg-white" />
              ))}
            </div>
          ) : visibleStudents.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-600">
              No students match your search.
            </p>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {visibleStudents.map((student) => (
                  <Link
                    key={student.student_id}
                    to={`/admin/student/${student.student_id}`}
                    className="block min-h-28 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-950">
                          {student.full_name}
                        </p>
                        <p className="mt-1 text-sm text-slate-500">
                          ID: {student.student_number}
                        </p>
                      </div>
                      <ArrowUpRight aria-hidden="true" className="shrink-0 text-slate-400" size={18} />
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                      <StatusBadge status={student.status} />
                      <span className="text-sm font-semibold tabular-nums text-slate-800">
                        {formatPeso(student.total_balance_due)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">
                      {student.items_remaining === 0
                        ? 'All clear'
                        : `${student.items_remaining} ${
                            student.items_remaining === 1 ? 'item' : 'items'
                          } remaining`}
                    </p>
                  </Link>
                ))}
              </div>

              <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th scope="col" className="px-5 py-3.5">Student name</th>
                      <th scope="col" className="px-5 py-3.5">Student ID</th>
                      <th scope="col" className="px-5 py-3.5">Status</th>
                      <th scope="col" className="px-5 py-3.5">Items remaining</th>
                      <th scope="col" className="px-5 py-3.5">Balance due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleStudents.map((student) => (
                      <tr key={student.student_id} className="hover:bg-slate-50">
                        <td className="px-5 py-1">
                          <Link
                            to={`/admin/student/${student.student_id}`}
                            className="flex min-h-12 items-center font-medium text-slate-950 hover:underline"
                          >
                            {student.full_name}
                          </Link>
                        </td>
                        <td className="px-5 py-3 text-sm text-slate-600">
                          {student.student_number}
                        </td>
                        <td className="px-5 py-3">
                          <StatusBadge status={student.status} />
                        </td>
                        <td className="px-5 py-3 text-sm text-slate-700">
                          {student.items_remaining}
                        </td>
                        <td className="px-5 py-3 text-sm font-semibold tabular-nums text-slate-800">
                          {formatPeso(student.total_balance_due)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
      <Toast toast={toast} onDismiss={clearToast} />
    </main>
  )
}
