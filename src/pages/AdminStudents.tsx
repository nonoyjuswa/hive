import { useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useStudentsAdmin } from '../hooks/useStudentsAdmin'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import { useAuth } from '../contexts/AuthContext'
import type { Student } from '../types/database'

export default function AdminStudents() {
  const hook = useStudentsAdmin()
  const { isMayor } = useAuth()
  const [showArchived, setShowArchived] = useState(false)
  const [query, setQuery] = useState('')
  const [sheet, setSheet] = useState<Student | null | undefined>(undefined)
  const [deleteStudent, setDeleteStudent] = useState<Student | null>(null)
  const [resetPinStudent, setResetPinStudent] = useState<Student | null>(null)
  const [lastName, setLastName] = useState('')
  const [firstName, setFirstName] = useState('')
  const [number, setNumber] = useState('')
  const [studentType, setStudentType] = useState<'regular' | 'irregular'>('regular')
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const visible = useMemo(
    () => hook.students.filter((student) =>
      (showArchived || student.is_active) &&
      `${student.full_name} ${student.student_number}`.toLowerCase().includes(query.trim().toLowerCase()),
    ),
    [hook.students, showArchived, query],
  )

  function open(student?: Student) {
    setSheet(student ?? null)
    setLastName(student?.last_name ?? '')
    setFirstName(student?.first_name ?? '')
    setNumber(student?.student_number ?? '')
    setStudentType(student?.student_type ?? 'regular')
    setFormError(null)
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!lastName.trim() || !firstName.trim() || !number.trim()) {
      setFormError('Enter a student number, last name, and first name.')
      return
    }
    setSaving(true)
    const result = sheet?.id
      ? await hook.edit(sheet.id, lastName.trim(), firstName.trim(), number.trim(), studentType)
      : await hook.add(lastName.trim(), firstName.trim(), number.trim(), studentType)
    setSaving(false)
    if (!result.ok) {
      setFormError(result.error)
      return
    }
    setSheet(undefined)
  }

  async function toggle(student: Student) {
    await hook.setArchived(student.id, !student.is_active)
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between px-4">
          <Link to="/admin" className="flex min-h-12 items-center gap-2 text-sm font-semibold">
            <ArrowLeft aria-hidden="true" size={18} /> Back to dashboard
          </Link>
          <button type="button" onClick={() => open()} className="flex min-h-12 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">
            <Plus aria-hidden="true" size={18} /> Add student
          </button>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-6">
        <h1 className="text-2xl font-semibold">Manage students</h1>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input aria-label="Search students" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or student number" className="h-12 flex-1 rounded-xl border border-slate-300 px-3" />
          <label className="flex min-h-12 items-center gap-2 text-sm">
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} className="size-5" /> Show archived
          </label>
        </div>
        {hook.error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{hook.error}</p>}
        <div className="mt-4 space-y-3">
          {visible.map((student) => (
            <article key={student.id} className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold">{student.full_name}</p>
                  <p className="text-sm text-slate-500">ID: {student.student_number}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {student.student_type === 'irregular' && <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-800">Irregular</span>}
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${student.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{student.is_active ? 'Active' : 'Archived'}</span>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => open(student)} className="min-h-12 rounded-xl border px-4 text-sm font-semibold">Edit</button>
                <button type="button" onClick={() => void toggle(student)} className="min-h-12 rounded-xl border px-4 text-sm font-semibold">{student.is_active ? 'Archive' : 'Restore'}</button>
                {isMayor && <button type="button" onClick={() => setResetPinStudent(student)} className="min-h-12 rounded-xl border px-4 text-sm font-semibold">Reset PIN</button>}
                {!student.is_active && <button type="button" onClick={() => setDeleteStudent(student)} className="min-h-12 rounded-xl border border-rose-200 px-4 text-sm font-semibold text-rose-700">Permanently delete</button>}
              </div>
            </article>
          ))}
        </div>
      </div>

      {sheet !== undefined && (
        <div className="fixed inset-0 z-[60] flex items-end bg-slate-950/45 md:items-center md:justify-center">
          <section role="dialog" aria-modal="true" className="w-full max-w-lg rounded-t-2xl bg-white p-5 md:rounded-2xl">
            <div className="flex justify-between">
              <h2 className="text-lg font-semibold">{sheet ? 'Edit student' : 'Add student'}</h2>
              <button type="button" aria-label="Close" onClick={() => setSheet(undefined)} className="flex size-11 items-center justify-center"><X aria-hidden="true" /></button>
            </div>
            <form onSubmit={submit} className="mt-4 space-y-4">
              <label className="block text-sm font-medium">Last name<input required value={lastName} onChange={(event) => setLastName(event.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3" /></label>
              <label className="block text-sm font-medium">First name<input required value={firstName} onChange={(event) => setFirstName(event.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3" /></label>
              <label className="block text-sm font-medium">Student number<input required value={number} onChange={(event) => setNumber(event.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3" /></label>
              <label className="block text-sm font-medium">Student type
                <select value={studentType} onChange={(event) => setStudentType(event.target.value as 'regular' | 'irregular')} className="mt-1 h-12 w-full rounded-xl border px-3">
                  <option value="regular">Regular</option>
                  <option value="irregular">Irregular</option>
                </select>
              </label>
              {formError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{formError}</p>}
              <button type="submit" disabled={saving} className="min-h-12 w-full rounded-xl bg-slate-950 text-sm font-semibold text-white">{saving ? 'Saving…' : 'Save student'}</button>
            </form>
          </section>
        </div>
      )}

      {deleteStudent && (
        <ConfirmDialog
          title="Permanently delete student?"
          description={`Deleting ${deleteStudent.full_name} also permanently deletes their clearance items and history.`}
          confirmLabel="Delete permanently"
          typeToConfirm={deleteStudent.student_number}
          error={actionError}
          onClose={() => { setDeleteStudent(null); setActionError(null) }}
          onConfirm={async () => {
            setActionError(null)
            const result = await hook.remove(deleteStudent.id)
            if (result.ok) setDeleteStudent(null)
            else setActionError(result.error)
          }}
        />
      )}
      {resetPinStudent && (
        <ConfirmDialog
          title={`Reset PIN for ${resetPinStudent.full_name}?`}
          description="The student's current PIN will be removed."
          confirmLabel="Reset PIN"
          error={actionError}
          onClose={() => { setResetPinStudent(null); setActionError(null) }}
          onConfirm={async () => {
            setActionError(null)
            const result = await hook.resetPin(resetPinStudent.id)
            if (result.ok) setResetPinStudent(null)
            else setActionError(result.error)
          }}
        />
      )}
    </main>
  )
}
