import { useMemo, useState, type FormEvent } from 'react'
import { ArrowLeft, Plus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useRequirementBoard } from '../hooks/useRequirementBoard'
import { ItemStatusCapsule } from '../components/ui/ItemStatusCapsule'
import type { ItemStatus } from '../types/database'

export default function AdminRequirementBoard() {
  const { isMayor, profile } = useAuth()
  const board = useRequirementBoard()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<ItemStatus | 'all'>('all')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<'student_council' | 'minor_org' | 'class'>('student_council')
  const [orgId, setOrgId] = useState('')
  const [regularOnly, setRegularOnly] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const requirements = useMemo(() => {
    const unique = new Map<string, string>()
    board.items.forEach((item) => unique.set(`${item.category}|${item.org_id ?? ''}|${item.title}`, item.title))
    return [...unique.values()]
  }, [board.items])
  const [requirement, setRequirement] = useState('')
  const selectedTitle = requirement || requirements[0] || ''
  const visibleItems = board.items.filter((item) =>
    (!selectedTitle || item.title === selectedTitle) &&
    (status === 'all' || item.status === status) &&
    board.students.some((student) =>
      student.id === item.student_id &&
      `${student.full_name} ${student.student_number}`.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )

  const counters = (['lacking', 'pending', 'complete', 'exempt'] as ItemStatus[]).reduce(
    (result, value) => ({ ...result, [value]: board.items.filter((item) => (!selectedTitle || item.title === selectedTitle) && item.status === value).length }),
    {} as Record<ItemStatus, number>,
  )

  async function addRequirement(event: FormEvent) {
    event.preventDefault()
    setFormError(null)
    if (!title.trim()) {
      setFormError('Enter a requirement title.')
      return
    }
    if (category === 'minor_org' && !orgId) {
      setFormError('Choose an organization.')
      return
    }
    const result = await board.assignRequirement({
      category,
      org_id: category === 'minor_org' ? orgId : null,
      title: title.trim(),
      description: description.trim(),
      regularOnly,
    })
    if (!result.ok) setFormError(result.error)
    else {
      setTitle('')
      setDescription('')
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center px-4">
          <Link to="/admin" className="flex min-h-12 items-center gap-2 text-sm font-semibold"><ArrowLeft aria-hidden="true" size={18} />Back to dashboard</Link>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-6">
        <h1 className="text-2xl font-semibold">Requirement board</h1>
        <div className="mt-5 grid gap-4 md:grid-cols-3">
          {(['lacking', 'pending', 'complete', 'exempt'] as ItemStatus[]).map((value) => (
            <button key={value} type="button" onClick={() => setStatus(status === value ? 'all' : value)} className="min-h-20 rounded-2xl border border-slate-200 bg-white p-4 text-left">
              <ItemStatusCapsule status={value} itemType="requirement" />
              <p className="mt-2 text-2xl font-semibold text-slate-950">{counters[value]}</p>
            </button>
          ))}
        </div>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input aria-label="Search students" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or student number" className="h-12 flex-1 rounded-xl border border-slate-300 px-3" />
          <select aria-label="Requirement" value={selectedTitle} onChange={(event) => setRequirement(event.target.value)} className="h-12 rounded-xl border border-slate-300 px-3">
            {requirements.map((title) => <option key={title} value={title}>{title}</option>)}
          </select>
        </div>
        {board.error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{board.error}</p>}
        {board.loading ? <p className="mt-5 text-sm text-slate-500">Loading…</p> : (
          <div className="mt-5 space-y-3">
            {visibleItems.map((item) => {
              const student = board.students.find((row) => row.id === item.student_id)
              if (!student) return null
              const editable = profile?.role === 'mayor' || (profile?.permissions.can_edit_requirements ?? false)
              return (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div><p className="font-semibold">{student.full_name}</p><p className="text-sm text-slate-500">{student.student_number}</p></div>
                    {editable ? (
                      <select
                        aria-label={`Status for ${student.full_name}`}
                        value={item.status}
                        onChange={(event) => void board.updateStatus(item.id, event.target.value as ItemStatus, item.note ?? '')}
                        className="min-h-12 rounded-xl border border-slate-300 px-3"
                      >
                        <option value="complete">Done</option><option value="lacking">Missing</option><option value="pending">Pending</option><option value="exempt">Exempt</option>
                      </select>
                    ) : <ItemStatusCapsule status={item.status} itemType="requirement" />}
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {isMayor && (
          <form onSubmit={addRequirement} className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="flex items-center gap-2 text-lg font-semibold"><Plus aria-hidden="true" size={18} />Add requirement for everyone</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">Title<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3" /></label>
              <label className="text-sm font-medium">Category<select value={category} onChange={(event) => setCategory(event.target.value as typeof category)} className="mt-1 h-12 w-full rounded-xl border px-3"><option value="student_council">Student Council</option><option value="minor_org">Organization</option><option value="class">Class</option></select></label>
              {category === 'minor_org' && <label className="text-sm font-medium">Organization<select value={orgId} onChange={(event) => setOrgId(event.target.value)} className="mt-1 h-12 w-full rounded-xl border px-3"><option value="">Choose organization</option>{board.organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}</select></label>}
              <label className="text-sm font-medium sm:col-span-2">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} className="mt-1 w-full rounded-xl border px-3 py-2" /></label>
              <label className="flex min-h-12 items-center gap-2 text-sm"><input type="checkbox" checked={regularOnly} onChange={(event) => setRegularOnly(event.target.checked)} className="size-5" />Regular students only</label>
            </div>
            {formError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{formError}</p>}
            <button type="submit" className="mt-4 min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">Assign requirement</button>
          </form>
        )}
      </div>
    </main>
  )
}
