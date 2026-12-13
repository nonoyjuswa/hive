import { useMemo, useState } from 'react'
import { ArrowUpRight, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import { TaskFormSheet, type TaskFormValue } from '../components/admin/TaskFormSheet'
import { Toast } from '../components/admin/Toast'
import { useAuth } from '../contexts/AuthContext'
import { useOrganizations } from '../hooks/useOrganizations'
import { useTasks, type TaskSummary } from '../hooks/useTasks'
import { useToast } from '../hooks/useToast'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceTask, Student } from '../types/database'
import { CLEARANCE_LEVELS } from '../utils/levels'
import { formatPeso } from '../utils/currency'

export default function AdminTasks() {
  const { isMayor } = useAuth()
  const { tasks, loading, error, load, createTask, updateTask, deleteTask } = useTasks()
  const { organizations } = useOrganizations()
  const { toast, showToast, clearToast } = useToast()
  const [query, setQuery] = useState('')
  const [formTask, setFormTask] = useState<ClearanceTask | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [students, setStudents] = useState<Student[]>([])
  const [studentsLoading, setStudentsLoading] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<TaskSummary | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const filteredTasks = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return tasks
    return tasks.filter((task) =>
      `${task.title} ${task.description ?? ''} ${task.type_tag}`.toLowerCase().includes(needle),
    )
  }, [query, tasks])

  async function openCreate() {
    setFormTask(null)
    setStudentsLoading(true)
    const { data, error: studentError } = await supabase
      .from('students')
      .select('id,student_number,full_name,last_name,first_name,student_type,is_active,created_at')
      .eq('is_active', true)
      .order('full_name')
    if (studentError) {
      console.error('Unable to load students for task assignment:', studentError)
      showToast('Student choices could not be loaded.', 'error')
      setStudentsLoading(false)
      return
    }
    setStudents((data ?? []) as Student[])
    setStudentsLoading(false)
    setFormOpen(true)
  }

  async function openEdit(task: TaskSummary) {
    setFormTask(task)
    setFormOpen(true)
  }

  async function saveTask(input: TaskFormValue) {
    if (formTask) {
      const result = await updateTask(formTask.id, input)
      if (!result.error) {
        showToast(`Changes apply to ${result.assigned} assignments.`)
        setFormOpen(false)
      }
      return result
    }
    const result = await createTask(input)
    if (!result.error) {
      showToast(`Assigned to ${result.assigned} students.`)
      setFormOpen(false)
    }
    return result
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    const deleteMessage = await deleteTask(deleteTarget.id)
    if (deleteMessage) {
      setDeleteError(deleteMessage)
      return
    }
    showToast('Task and its assignments were deleted.')
    setDeleteTarget(null)
  }

  function renderTask(task: TaskSummary) {
    return (
      <article key={task.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <Link to={`/admin/tasks/${task.id}`} className="min-w-0 flex-1 rounded-lg focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200">
            <h3 className="break-words font-semibold text-slate-950">{task.title}</h3>
            {task.description && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{task.description}</p>}
            <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-700">Open task board <ArrowUpRight aria-hidden="true" size={15}/></span>
          </Link>
          {isMayor && !task.is_system && (
            <div className="flex shrink-0 gap-1">
              <button type="button" aria-label={`Edit ${task.title}`} onClick={() => void openEdit(task)} className="flex size-11 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"><Pencil aria-hidden="true" size={17}/></button>
              <button type="button" aria-label={`Delete ${task.title}`} onClick={() => { setDeleteTarget(task); setDeleteError(null) }} className="flex size-11 items-center justify-center rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50"><Trash2 aria-hidden="true" size={17}/></button>
            </div>
          )}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-3 text-sm text-slate-600">
          <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium capitalize">{task.type_tag}</span>
          {task.amount != null && <span className="font-semibold tabular-nums text-slate-800">{formatPeso(Number(task.amount))}</span>}
          {task.due_date && <span>Due {new Date(`${task.due_date}T00:00:00`).toLocaleDateString()}</span>}
          <span className="ml-auto flex flex-wrap gap-3 font-medium">
            <span>{task.counts.lacking ?? 0} lacking</span>
            <span>{task.counts.pending ?? 0} pending</span>
            <span>{task.counts.complete ?? 0} complete</span>
          </span>
        </div>
      </article>
    )
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div>
            <Link to="/admin" className="text-sm font-semibold text-slate-600 hover:text-slate-950">← Dashboard</Link>
            <h1 className="mt-1 text-xl font-semibold text-slate-950">Tasks</h1>
          </div>
          {isMayor && <button type="button" onClick={() => void openCreate()} disabled={studentsLoading} className="flex min-h-12 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60"><Plus aria-hidden="true" size={17}/>{studentsLoading ? 'Loading…' : 'Add Task'}</button>}
        </div>
      </header>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <label className="relative block">
          <Search aria-hidden="true" size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search tasks" className="min-h-12 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base"/>
        </label>
        {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}<button type="button" onClick={() => void load()} className="ml-3 font-semibold underline">Retry</button></div>}
        {loading ? <p className="py-12 text-center text-sm text-slate-600">Loading tasks…</p> : (
          <div className="space-y-7">
            {CLEARANCE_LEVELS.map((level) => {
              const levelTasks = filteredTasks.filter((task) => task.category === level.category)
              return (
                <section key={level.category} aria-labelledby={`level-${level.category}`}>
                  <h2 id={`level-${level.category}`} className="mb-3 text-lg font-semibold text-slate-950">{level.label}</h2>
                  {levelTasks.length ? <div className="space-y-3">{levelTasks.map(renderTask)}</div> : <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-500">No matching tasks.</p>}
                </section>
              )
            })}
          </div>
        )}
      </div>
      {formOpen && (
        <TaskFormSheet
          task={formTask}
          organizations={organizations}
          students={students}
          onClose={() => setFormOpen(false)}
          onSave={saveTask}
        />
      )}
      {deleteTarget && (
        <ConfirmDialog
          title="Delete task and assignments?"
          description="This removes the task and all of its student assignments."
          confirmLabel="Delete task"
          typeToConfirm={deleteTarget.title}
          error={deleteError}
          onConfirm={confirmDelete}
          onClose={() => setDeleteTarget(null)}
        />
      )}
      <Toast toast={toast} onDismiss={clearToast}/>
    </main>
  )
}
