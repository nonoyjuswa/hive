import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, Copy, Search } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { AssignmentPanel } from '../components/admin/AssignmentPanel'
import { ItemStatusCapsule } from '../components/ui/ItemStatusCapsule'
import { Toast } from '../components/admin/Toast'
import { useAuth } from '../contexts/AuthContext'
import { useStatuses } from '../hooks/useStatuses'
import { useToast } from '../hooks/useToast'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceItem, Student } from '../types/database'
import { downloadCsv, timestampedName, toCsv } from '../utils/csvExport'
import { levelLabel } from '../utils/levels'
import { canEditItem } from '../utils/permissions'

type FollowUpAssignment = ClearanceItem & {
  student: Pick<Student, 'id' | 'full_name' | 'student_number'>
  task_title: string
}

const PAGE_SIZE = 1000

export default function AdminFollowUp() {
  const { profile } = useAuth()
  const { statuses: allStatuses } = useStatuses()
  const { toast, showToast, clearToast } = useToast()
  const [searchParams] = useSearchParams()
  const [assignments, setAssignments] = useState<FollowUpAssignment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') ?? 'all')
  const [taskFilter, setTaskFilter] = useState('all')
  const [activeAssignment, setActiveAssignment] = useState<FollowUpAssignment | null>(null)
  const boardStatuses = useStatuses(activeAssignment?.task_id)

  const loadData = useCallback(async () => {
    const followUpStatuses = allStatuses.filter((status) => status.needs_follow_up)
    try {
      const rows: ClearanceItem[] = []
      if (followUpStatuses.length) {
        for (let from = 0; ; from += PAGE_SIZE) {
          const { data, error: itemError } = await supabase
            .from('clearance_items')
            .select('*')
            .in('status_id', followUpStatuses.map((status) => status.id))
            .order('updated_at', { ascending: false })
            .range(from, from + PAGE_SIZE - 1)
          if (itemError) throw itemError
          const page = (data ?? []) as ClearanceItem[]
          rows.push(...page)
          if (page.length < PAGE_SIZE) break
        }
      }

      const studentIds = [...new Set(rows.map((item) => item.student_id))]
      const taskIds = [...new Set(rows.map((item) => item.task_id))]
      const [studentsResult, tasksResult] = await Promise.all([
        studentIds.length
          ? supabase.from('students').select('id,full_name,student_number').in('id', studentIds)
          : Promise.resolve({ data: [], error: null }),
        taskIds.length
          ? supabase.from('tasks').select('id,title').in('id', taskIds)
          : Promise.resolve({ data: [], error: null }),
      ])
      if (studentsResult.error) throw studentsResult.error
      if (tasksResult.error) throw tasksResult.error
      const students = new Map((studentsResult.data ?? []).map((student) => [student.id, student]))
      const tasks = new Map((tasksResult.data ?? []).map((task) => [task.id, task.title]))
      setAssignments(rows.flatMap((item) => {
        const student = students.get(item.student_id)
        const taskTitle = tasks.get(item.task_id)
        return student && taskTitle ? [{ ...item, student, task_title: taskTitle }] : []
      }))
      setError(null)
    } catch (caught) {
      console.error('Unable to load follow-up assignments:', caught)
      setError('Unable to load follow-up assignments. Check your connection and account permissions, then try again.')
    } finally {
      setLoading(false)
    }
  }, [allStatuses])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    await loadData()
  }, [loadData])

  useEffect(() => { void loadData() }, [loadData])

  const visibleAssignments = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return assignments.filter((item) =>
      (statusFilter === 'all' || item.status_id === statusFilter) &&
      (taskFilter === 'all' || item.task_id === taskFilter) &&
      (!needle || `${item.student.full_name} ${item.student.student_number} ${item.title} ${item.task_title}`.toLowerCase().includes(needle)),
    )
  }, [assignments, query, statusFilter, taskFilter])

  const taskOptions = useMemo(
    () => [...new Map(assignments.map((item) => [item.task_id, item.task_title])).entries()],
    [assignments],
  )

  const taskCounts = useMemo(() => {
    const counts = new Map<string, number>()
    visibleAssignments.forEach((item) => counts.set(item.task_title, (counts.get(item.task_title) ?? 0) + 1))
    return [...counts.entries()]
  }, [visibleAssignments])

  async function markComplete(item: FollowUpAssignment) {
    if (!canEditItem(profile, item)) return
    const error = await saveAssignment(item.id, {
      status: 'complete',
      note: item.note,
      link: item.link,
      amount_paid: Number(item.amount_paid ?? item.amount),
      receipt_ref: item.receipt_ref,
      paid_on: item.paid_on,
    })
    if (error) showToast(error, 'error')
  }

  async function copyNames() {
    const names = visibleAssignments.map((item) => item.student.full_name).join('\n')
    if (!names) {
      showToast('There are no names to copy.', 'error')
      return
    }
    try {
      await navigator.clipboard.writeText(names)
      showToast(`${visibleAssignments.length} names copied.`)
      return
    } catch (caught) {
      console.error('Clipboard API unavailable; trying text selection fallback:', caught)
    }
    const textarea = document.createElement('textarea')
    textarea.value = names
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    textarea.remove()
    if (copied) showToast(`${visibleAssignments.length} names copied.`)
    else showToast('Copy failed. Select and copy the names manually.', 'error')
  }

  function exportAssignments() {
    downloadCsv(
      timestampedName('follow-up-assignments'),
      toCsv(
        ['Name', 'Student number', 'Task', 'Status'],
        visibleAssignments.map((item) => [
          item.student.full_name,
          item.student.student_number,
          item.task_title,
          allStatuses.find((status) => status.key === item.status)?.name ?? item.status,
        ]),
      ),
    )
  }

  async function saveAssignment(id: string, value: Pick<ClearanceItem, 'status' | 'note' | 'link' | 'amount_paid' | 'receipt_ref' | 'paid_on'>) {
    const { data, error: updateError } = await supabase
      .from('clearance_items')
      .update(value)
      .eq('id', id)
      .select('*')
      .maybeSingle()
    if (updateError) {
      console.error('Unable to update follow-up assignment:', updateError)
      return updateError.message.includes('requires a note')
        ? 'This status requires a note.'
        : 'The assignment could not be updated.'
    }
    if (!data) return 'Not allowed or assignment no longer exists.'
    setAssignments((current) => current.flatMap((item) => {
      if (item.id !== id) return [item]
      const status = allStatuses.find((candidate) => candidate.key === data.status)
      if (!status?.needs_follow_up) return []
      return [{ ...item, ...data } as FollowUpAssignment]
    }))
    setActiveAssignment(null)
    showToast('Assignment updated.')
    return null
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/admin" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-600"><ArrowLeft aria-hidden="true" size={17}/>Dashboard</Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-950">Follow-up</h1>
          <p className="mt-1 text-sm text-slate-600">Students who paid but still need something done (e.g. handover or ordering).</p>
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        <label className="relative block">
          <Search aria-hidden="true" size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search students or assignments" className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base"/>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
              <option value="all">All follow-up statuses</option>
              {allStatuses.filter((status) => status.needs_follow_up).map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">Task
            <select value={taskFilter} onChange={(event) => setTaskFilter(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
              <option value="all">All tasks</option>
              {taskOptions.map(([id, title]) => <option key={id} value={id}>{title}</option>)}
            </select>
          </label>
        </div>
        {taskCounts.length > 0 && (
          <p className="rounded-xl bg-slate-100 px-3 py-2 text-sm text-slate-700">
            {taskCounts.map(([title, count]) => `${title}: ${count}`).join(', ')}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void copyNames()} disabled={!visibleAssignments.length} className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"><Copy aria-hidden="true" size={16}/>Copy names</button>
          <button type="button" onClick={exportAssignments} disabled={!visibleAssignments.length} className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50"><ArrowDownToLine aria-hidden="true" size={16}/>Export CSV</button>
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}<button type="button" onClick={() => void load()} className="ml-3 font-semibold underline">Retry</button></p>}
        {loading ? <p className="py-12 text-center text-sm text-slate-600">Loading follow-up items…</p> : visibleAssignments.length ? (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[52rem] border-collapse text-left">
              <thead className="bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr><th className="px-4 py-3">Name</th><th className="px-4 py-3">Student number</th><th className="px-4 py-3">Task</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Note</th><th className="px-4 py-3">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleAssignments.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3"><button type="button" onClick={() => setActiveAssignment(item)} className="min-h-11 text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2">{item.student.full_name}</button><span className="block text-xs text-slate-500">{levelLabel(item.category)}</span></td>
                    <td className="px-4 py-3 text-sm text-slate-700">{item.student.student_number}</td>
                    <td className="px-4 py-3 text-sm text-slate-700">{item.task_title}<span className="block text-xs text-slate-500">{item.title}</span></td>
                    <td className="px-4 py-3"><ItemStatusCapsule status={allStatuses.find((status) => status.key === item.status) ?? item.status}/></td>
                    <td className="max-w-64 px-4 py-3 text-sm text-slate-600">{item.note || '—'}</td>
                    <td className="px-4 py-3">
                      <button type="button" disabled={!canEditItem(profile, item)} onClick={() => void markComplete(item)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">Mark complete</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No follow-up assignments found.</p>}
      </div>
      {activeAssignment && !boardStatuses.loading && (
        <AssignmentPanel
          assignment={activeAssignment}
          statuses={boardStatuses.allowedStatuses}
          profile={profile}
          onClose={() => setActiveAssignment(null)}
          onSave={saveAssignment}
        />
      )}
      <Toast toast={toast} onDismiss={clearToast}/>
    </main>
  )
}
