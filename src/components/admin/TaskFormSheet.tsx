import { useMemo, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type {
  ClearanceCategory,
  ClearanceTask,
  ItemType,
  Organization,
  Student,
  TaskLink,
} from '../../types/database'
import { CLEARANCE_LEVELS } from '../../utils/levels'

export interface TaskFormValue {
  category: ClearanceCategory
  orgId: string | null
  typeTag: ItemType
  title: string
  description: string
  amount: number | null
  dueDate: string | null
  links: TaskLink[]
  appliesTo: ClearanceTask['applies_to']
  studentIds: string[]
}

interface TaskFormSheetProps {
  task?: ClearanceTask | null
  organizations: Organization[]
  students: Student[]
  onClose: () => void
  onSave: (value: TaskFormValue) => Promise<{ error: string | null; assigned: number }>
}

const TYPES: Array<{ value: ItemType; label: string }> = [
  { value: 'requirement', label: 'Requirement' },
  { value: 'fee', label: 'Fee' },
  { value: 'penalty', label: 'Penalty item' },
  { value: 'other', label: 'Other' },
]

const INPUT_CLASS = 'mt-1.5 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base'

export function TaskFormSheet({ task, organizations, students, onClose, onSave }: TaskFormSheetProps) {
  const [category, setCategory] = useState<ClearanceCategory>(task?.category ?? 'student_council')
  const [orgId, setOrgId] = useState(task?.org_id ?? '')
  const [typeTag, setTypeTag] = useState<ItemType>(task?.type_tag ?? 'requirement')
  const [title, setTitle] = useState(task?.title ?? '')
  const [description, setDescription] = useState(task?.description ?? '')
  const [amount, setAmount] = useState(task?.amount == null ? '' : String(task.amount))
  const [dueDate, setDueDate] = useState(task?.due_date ?? '')
  const [links, setLinks] = useState<TaskLink[]>(task?.links ?? [])
  const [appliesTo, setAppliesTo] = useState<ClearanceTask['applies_to']>(task?.applies_to ?? 'all')
  const [studentIds, setStudentIds] = useState<string[]>([])
  const [studentQuery, setStudentQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const filteredStudents = useMemo(() => {
    const query = studentQuery.trim().toLowerCase()
    if (!query) return students.slice(0, 100)
    return students.filter((student) =>
      `${student.full_name} ${student.student_number}`.toLowerCase().includes(query),
    ).slice(0, 100)
  }, [studentQuery, students])

  function updateLink(index: number, patch: Partial<TaskLink>) {
    setLinks((current) => current.map((link, linkIndex) =>
      linkIndex === index ? { ...link, ...patch } : link,
    ))
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    setError(null)
    if (category === 'minor_org' && !orgId) {
      setError('Choose an organization.')
      return
    }
    if (appliesTo === 'selected' && !task && studentIds.length === 0) {
      setError('Select at least one student.')
      return
    }
    const cleanedLinks = links.filter((link) => link.label.trim() || link.url.trim())
    if (cleanedLinks.some((link) =>
      !link.label.trim() || !/^https?:\/\/\S+$/i.test(link.url.trim()),
    )) {
      setError('Each reference link needs a label and a valid http:// or https:// URL.')
      return
    }
    setSaving(true)
    void onSave({
      category,
      orgId: category === 'minor_org' ? orgId : null,
      typeTag,
      title: title.trim(),
      description: description.trim(),
      amount: amount.trim() === '' ? null : Number(amount),
      dueDate: dueDate || null,
      links: cleanedLinks.map((link) => ({ label: link.label.trim(), url: link.url.trim() })),
      appliesTo,
      studentIds,
    }).then((result) => {
      if (result.error) {
        setError(result.error)
        return
      }
      onClose()
    }).finally(() => setSaving(false))
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/45 p-0 md:items-center md:p-5" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose()
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="task-form-title" className="max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl md:rounded-2xl">
        <header className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">{task ? 'Update shared details for all assignments' : 'Create one task and assign it to students'}</p>
            <h2 id="task-form-title" className="mt-1 text-xl font-semibold text-slate-950">{task ? 'Edit task' : 'Add task'}</h2>
          </div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close task form" className="flex size-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"><X aria-hidden="true" size={19}/></button>
        </header>

        <form onSubmit={submit} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-800">
              Source
              <select value={category} disabled={Boolean(task)} onChange={(event) => setCategory(event.target.value as ClearanceCategory)} className={INPUT_CLASS}>
                {CLEARANCE_LEVELS.map((level) => <option key={level.category} value={level.category}>{level.label}</option>)}
              </select>
            </label>
            {category === 'minor_org' && (
              <label className="text-sm font-semibold text-slate-800">
                Organization
                <select required value={orgId} disabled={Boolean(task)} onChange={(event) => setOrgId(event.target.value)} className={INPUT_CLASS}>
                  <option value="">Choose an organization</option>
                  {organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                </select>
              </label>
            )}
            <label className="text-sm font-semibold text-slate-800">
              Type tag
              <select value={typeTag} disabled={Boolean(task)} onChange={(event) => setTypeTag(event.target.value as ItemType)} className={INPUT_CLASS}>
                {TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
              </select>
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Title
              <input required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} className={INPUT_CLASS}/>
            </label>
          </div>
          <label className="block text-sm font-semibold text-slate-800">
            Description / instructions
            <textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"/>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold text-slate-800">
              Amount (optional)
              <input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className={INPUT_CLASS} placeholder="No money due"/>
            </label>
            <label className="text-sm font-semibold text-slate-800">
              Due date (optional)
              <input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} className={INPUT_CLASS}/>
            </label>
          </div>

          <fieldset>
            <div className="flex items-center justify-between gap-3">
              <legend className="text-sm font-semibold text-slate-800">Reference links (up to 5)</legend>
              <button type="button" disabled={links.length >= 5} onClick={() => setLinks((current) => [...current, { label: '', url: '' }])} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50">Add link</button>
            </div>
            <div className="mt-2 space-y-2">
              {links.map((link, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
                  <input aria-label={`Link ${index + 1} label`} value={link.label} onChange={(event) => updateLink(index, { label: event.target.value })} placeholder="Label" className="min-h-12 rounded-xl border border-slate-300 px-3"/>
                  <input aria-label={`Link ${index + 1} URL`} type="url" value={link.url} onChange={(event) => updateLink(index, { url: event.target.value })} placeholder="https://" className="min-h-12 rounded-xl border border-slate-300 px-3"/>
                  <button type="button" aria-label={`Remove link ${index + 1}`} onClick={() => setLinks((current) => current.filter((_, linkIndex) => linkIndex !== index))} className="min-h-12 rounded-xl border border-slate-300 px-3 text-sm text-slate-600">Remove</button>
                </div>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-800">Applies to</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {([
                ['all','All students'],
                ['regular','Regular students only'],
                ['irregular','Irregular students only'],
                ['selected','Selected students'],
              ] as const).map(([value,label]) => (
                <label key={value} className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 text-sm ${task ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-slate-200 text-slate-800'}`}>
                  <input type="radio" name="task-applies-to" checked={appliesTo === value} disabled={Boolean(task)} onChange={() => setAppliesTo(value)} className="size-4"/>
                  {label}
                </label>
              ))}
            </div>
            {task ? (
              <p className="mt-2 text-sm text-slate-500">The assignment audience is fixed after task creation.</p>
            ) : appliesTo === 'selected' ? (
              <div className="mt-3 rounded-xl border border-slate-200 p-3">
                <input value={studentQuery} onChange={(event) => setStudentQuery(event.target.value)} placeholder="Search students by name or number" className="min-h-12 w-full rounded-xl border border-slate-300 px-3"/>
                <p className="mt-2 text-xs text-slate-500">{studentIds.length} selected</p>
                <ul className="mt-2 max-h-52 divide-y divide-slate-100 overflow-y-auto">
                  {filteredStudents.map((student) => (
                    <li key={student.id}>
                      <label className="flex min-h-12 items-center gap-3 py-1 text-sm">
                        <input type="checkbox" checked={studentIds.includes(student.id)} onChange={(event) => setStudentIds((current) => event.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id))} className="size-5"/>
                        <span className="min-w-0 flex-1 truncate">{student.full_name}</span>
                        <span className="shrink-0 text-slate-500">{student.student_number}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </fieldset>
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{error}</p>}
          <footer className="flex flex-col-reverse gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={saving} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancel</button>
            <button type="submit" disabled={saving} className="min-h-12 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white disabled:opacity-60">{saving ? 'Saving…' : task ? 'Save changes' : 'Create task'}</button>
          </footer>
        </form>
      </section>
    </div>
  )
}
