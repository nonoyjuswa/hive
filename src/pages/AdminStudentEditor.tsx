import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowUpRight } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { AssignmentPanel } from '../components/admin/AssignmentPanel'
import { StudentPenaltyPanel } from '../components/admin/StudentPenaltyPanel'
import { Toast } from '../components/admin/Toast'
import { ItemStatusCapsule } from '../components/ui/ItemStatusCapsule'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useAdminStudent } from '../hooks/useAdminStudent'
import { useStatuses } from '../hooks/useStatuses'
import { useToast } from '../hooks/useToast'
import { useAuth } from '../contexts/AuthContext'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceItem } from '../types/database'
import { formatPeso } from '../utils/currency'
import { CLEARANCE_LEVELS } from '../utils/levels'
import { calculateStudentStatus } from '../utils/status'
import { amountRemaining } from '../utils/payments'

export default function AdminStudentEditor() {
  const { studentId } = useParams<{ studentId: string }>()
  const { profile } = useAuth()
  const { student, items, loading, error, refetch } = useAdminStudent(studentId)
  const { statuses } = useStatuses()
  const [activeAssignment, setActiveAssignment] = useState<ClearanceItem | null>(null)
  const assignmentStatuses = useStatuses(activeAssignment?.task_id)
  const { toast, showToast, clearToast } = useToast()

  const itemsByLevel = useMemo(
    () => new Map(CLEARANCE_LEVELS.map((level) => [
      level.category,
      items.filter((item) => item.category === level.category),
    ])),
    [items],
  )
  const unsettledCount = items.filter((item) => !item.is_settled).length
  const balanceDue = items
    .filter((item) => item.status === 'lacking')
    .reduce((sum, item) => sum + amountRemaining(item), 0)

  async function saveAssignment(id: string, value: Pick<ClearanceItem, 'status' | 'note' | 'link' | 'amount_paid' | 'receipt_ref' | 'paid_on'>) {
    const { data, error: updateError } = await supabase
      .from('clearance_items')
      .update(value)
      .eq('id', id)
      .select('id')
      .maybeSingle()
    if (updateError) {
      console.error('Unable to update student assignment:', updateError)
      return updateError.message.includes('requires a note')
        ? 'This status requires a note.'
        : 'The assignment could not be updated.'
    }
    if (!data) return 'Not allowed or assignment no longer exists.'
    refetch()
    showToast('Assignment updated.')
    setActiveAssignment(null)
    return null
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading student assignments…</main>
  }
  if (error || !student) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-white p-6">
          <p role="alert" className="text-sm text-rose-900">{error ?? 'This student was not found.'}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={refetch} className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">Try again</button>
            <Link to="/admin" className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Back to dashboard</Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/admin" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-600"><ArrowLeft aria-hidden="true" size={17}/>Students</Link>
          <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold text-slate-950">{student.full_name}</h1>
              <p className="mt-1 text-sm text-slate-500">Student ID: {student.student_number}</p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <StatusBadge status={calculateStudentStatus(unsettledCount)}/>
              <span className="rounded-xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white">Balance due {formatPeso(balanceDue)}</span>
            </div>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {CLEARANCE_LEVELS.map((level) => {
          const levelItems = itemsByLevel.get(level.category) ?? []
          return (
            <section key={level.category} aria-labelledby={`student-level-${level.category}`} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              <h2 id={`student-level-${level.category}`} className="text-lg font-semibold text-slate-950">{level.label}</h2>
              {levelItems.length ? (
                <ul className="mt-3 divide-y divide-slate-100">
                  {levelItems.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <button type="button" onClick={() => setActiveAssignment(item)} className="block min-h-11 text-left font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2">{item.title}</button>
                        <p className="text-sm text-slate-500">{item.org_id ? 'Organization assignment' : item.item_type}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <ItemStatusCapsule status={statuses.find((status) => status.key === item.status) ?? item.status}/>
                        {Number(item.amount) > 0 && (
                          <span className="text-sm font-semibold tabular-nums text-slate-800">
                            {Number(item.amount_paid ?? 0) > 0 && Number(item.amount_paid) < Number(item.amount)
                              ? `₱${amountRemaining(item).toFixed(2)} remaining of ${formatPeso(Number(item.amount))}`
                              : formatPeso(Number(item.amount))}
                          </span>
                        )}
                        <Link to={`/admin/tasks/${item.task_id}`} aria-label={`Open task board for ${item.title}`} className="flex size-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"><ArrowUpRight aria-hidden="true" size={18}/></Link>
                      </div>
                      {item.note && <p className="basis-full text-sm text-slate-600">{item.note}</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No assignments in this level.</p>}
            </section>
          )
        })}
        <StudentPenaltyPanel studentId={student.id} />
      </div>
      {activeAssignment && !assignmentStatuses.loading && !assignmentStatuses.error && (
        <AssignmentPanel
          assignment={{ ...activeAssignment, student: { full_name: student.full_name, student_number: student.student_number } }}
          statuses={assignmentStatuses.allowedStatuses}
          profile={profile}
          onClose={() => setActiveAssignment(null)}
          onSave={saveAssignment}
        />
      )}
      {activeAssignment && assignmentStatuses.error && <p role="alert" className="sr-only">{assignmentStatuses.error}</p>}
      <Toast toast={toast} onDismiss={clearToast}/>
    </main>
  )
}
