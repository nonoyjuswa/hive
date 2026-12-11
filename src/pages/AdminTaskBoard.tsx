import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import { ArrowLeft, GripVertical, Plus, Trash2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { AssignmentPanel } from '../components/admin/AssignmentPanel'
import { ItemStatusCapsule } from '../components/ui/ItemStatusCapsule'
import { StatusLegend } from '../components/ui/StatusLegend'
import { Toast } from '../components/admin/Toast'
import { useAuth } from '../contexts/AuthContext'
import { useStatuses } from '../hooks/useStatuses'
import { useTaskBoard, type AssignmentCard } from '../hooks/useTaskBoard'
import { useToast } from '../hooks/useToast'
import type { ClearanceStatus, StatusColor } from '../types/database'
import { formatPeso } from '../utils/currency'
import { levelLabel } from '../utils/levels'
import { isPartiallyPaid } from '../utils/payments'
import { taskExportCsv, taskExportFilename } from '../utils/taskTransfer'
import { downloadCsv } from '../utils/csvExport'
import { TaskImportDialog } from '../components/admin/TaskImportDialog'

function AssignmentCardView({
  assignment,
  statusDetails,
  selected,
  selectMode,
  onSelect,
  onOpen,
  onMove,
  moveStatuses,
}: {
  assignment: AssignmentCard
  statusDetails?: ClearanceStatus
  selected: boolean
  selectMode: boolean
  onSelect: (checked: boolean) => void
  onOpen: () => void
  onMove: (statusKey: string) => void
  moveStatuses: ClearanceStatus[]
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: assignment.id })
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` }
    : undefined
  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`rounded-xl border bg-white p-3 shadow-sm ${isDragging ? 'opacity-40' : 'border-slate-200'}`}
    >
      <div className="flex items-start gap-2">
        {selectMode && (
          <input
            type="checkbox"
            aria-label={`Select ${assignment.student.full_name}`}
            checked={selected}
            onChange={(event) => onSelect(event.target.checked)}
            className="mt-1 size-5 shrink-0"
          />
        )}
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className="block truncate font-semibold text-slate-950">{assignment.student.full_name}</span>
          <span className="mt-0.5 block text-xs text-slate-500">{assignment.student.student_number}</span>
        </button>
        <button
          type="button"
          aria-label={`Drag ${assignment.student.full_name}`}
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          {...attributes}
          {...listeners}
        >
          <GripVertical aria-hidden="true" size={18}/>
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <ItemStatusCapsule status={statusDetails ?? assignment.status}/>
        {Number(assignment.amount) > 0 && (
          <span className="text-sm font-semibold tabular-nums text-slate-800">
            {isPartiallyPaid(assignment)
              ? `₱${Number(assignment.amount_paid).toFixed(2)} / ₱${Number(assignment.amount).toFixed(2)}`
              : formatPeso(Number(assignment.amount))}
          </span>
        )}
      </div>
      <label className="mt-3 block text-xs font-medium text-slate-600">
        Tap to move
        <select
          aria-label={`Move ${assignment.student.full_name} to status`}
          value={assignment.status}
          onChange={(event) => onMove(event.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-800"
        >
          {moveStatuses.map((status) => <option key={status.id} value={status.key}>{status.name}</option>)}
        </select>
      </label>
    </article>
  )
}

function StatusColumn({
  status,
  assignments,
  children,
}: {
  status: ClearanceStatus
  assignments: AssignmentCard[]
  children: ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id })
  return (
    <section ref={setNodeRef} aria-labelledby={`status-${status.id}`} className={`min-w-[17rem] flex-1 rounded-2xl border p-3 ${isOver ? 'border-slate-500 bg-slate-100' : 'border-slate-200 bg-slate-100/70'}`}>
      <header className="mb-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id={`status-${status.id}`}><ItemStatusCapsule status={status}/></h2>
          <span className="rounded-full bg-white px-2.5 py-1 text-xs font-semibold tabular-nums text-slate-700">{assignments.length}</span>
        </div>
        <details className="mt-2 text-xs text-slate-600">
          <summary className="min-h-8 cursor-pointer font-medium">Status definition</summary>
          <p className="pb-1 leading-5">{status.definition}</p>
        </details>
      </header>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

export default function AdminTaskBoard() {
  const { taskId } = useParams<{ taskId: string }>()
  const { profile, isMayor } = useAuth()
  const board = useTaskBoard(taskId)
  const statusHook = useStatuses(taskId)
  const { toast, showToast, clearToast } = useToast()
  const [query, setQuery] = useState('')
  const [activeAssignment, setActiveAssignment] = useState<AssignmentCard | null>(null)
  const [initialStatus, setInitialStatus] = useState<string | undefined>()
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkStatusId, setBulkStatusId] = useState('')
  const [selectMode, setSelectMode] = useState(false)
  const [showStatusDialog, setShowStatusDialog] = useState(false)
  const [draggedAssignment, setDraggedAssignment] = useState<AssignmentCard | null>(null)
  const [newStatusName, setNewStatusName] = useState('')
  const [newStatusColor, setNewStatusColor] = useState<StatusColor>('purple')
  const [newStatusDefinition, setNewStatusDefinition] = useState('')
  const [newStatusBlocks, setNewStatusBlocks] = useState(true)
  const [newStatusFollowUp, setNewStatusFollowUp] = useState(false)
  const [creatingStatus, setCreatingStatus] = useState(false)
  const [exportFilter, setExportFilter] = useState<'all' | 'settled' | 'unsettled'>('all')
  const [importOpen, setImportOpen] = useState(false)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor),
  )

  const visibleAssignments = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return board.assignments
    return board.assignments.filter((assignment) =>
      `${assignment.student.full_name} ${assignment.student.student_number}`.toLowerCase().includes(needle),
    )
  }, [board.assignments, query])

  async function move(ids: string[], status: ClearanceStatus) {
    const error = await board.moveAssignments(ids, status)
    if (error) showToast(error, 'error')
    else {
      setSelectedIds([])
      setBulkStatusId('')
    }
  }

  function moveCard(assignment: AssignmentCard, statusKey: string) {
    const target = statusHook.allowedStatuses.find((status) => status.key === statusKey)
    if (!target || target.key === assignment.status) return
    if (target.requires_note) {
      setInitialStatus(target.key)
      setActiveAssignment(assignment)
      return
    }
    void move([assignment.id], target)
  }

  function handleDragEnd(event: DragEndEvent) {
    setDraggedAssignment(null)
    if (!event.over) return
    const assignmentId = String(event.active.id)
    const target = statusHook.allowedStatuses.find((status) => status.id === String(event.over?.id))
    if (!target) return
    const assignment = board.assignments.find((item) => item.id === assignmentId)
    if (!assignment || target.key === assignment.status) return
    if (target.requires_note) {
      setInitialStatus(target.key)
      setActiveAssignment(assignment)
      return
    }
    void move([assignment.id], target)
  }

  async function toggleOptional(status: ClearanceStatus, enabled: boolean) {
    const error = enabled
      ? await statusHook.enableTaskStatus(status.id)
      : await statusHook.disableTaskStatus(status.id)
    if (error) showToast(error, 'error')
    else showToast(`${status.name} ${enabled ? 'enabled' : 'disabled'}.`)
  }

  async function createStatus(event: FormEvent) {
    event.preventDefault()
    setCreatingStatus(true)
    const error = await statusHook.createTaskStatus({
      name: newStatusName.trim(),
      color: newStatusColor,
      definition: newStatusDefinition.trim(),
      blocks: newStatusBlocks,
      followUp: newStatusFollowUp,
    })
    setCreatingStatus(false)
    if (error) {
      showToast(error, 'error')
      return
    }
    setNewStatusName('')
    setNewStatusDefinition('')
    showToast('Task-only status created.')
  }

  if (board.loading || statusHook.loading) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Loading task board…</main>
  }
  if (board.error || statusHook.error || !board.task) {
    return <main className="min-h-screen bg-slate-50 p-5"><p role="alert" className="mx-auto max-w-xl rounded-xl bg-rose-50 p-4 text-sm text-rose-900">{board.error ?? statusHook.error ?? 'Task not found.'}</p><Link to="/admin/tasks" className="mx-auto mt-4 block min-h-12 max-w-xl text-sm font-semibold underline">Back to tasks</Link></main>
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-[100rem] px-4 py-4 sm:px-6 lg:px-8">
          <Link to="/admin/tasks" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-600"><ArrowLeft aria-hidden="true" size={17}/>All tasks</Link>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm text-slate-500">{levelLabel(board.task.category)} · {board.task.type_tag}</p>
              <h1 className="mt-1 text-2xl font-semibold text-slate-950">{board.task.title}</h1>
              {board.task.description && <p className="mt-1 max-w-3xl text-sm text-slate-600">{board.task.description}</p>}
            </div>
            <div className="flex flex-col items-start gap-1.5 sm:items-end">
              <div className="flex flex-wrap gap-2">
                <label className="sr-only" htmlFor="task-export-filter">Export filter</label>
                <select id="task-export-filter" value={exportFilter} onChange={(event) => setExportFilter(event.target.value as typeof exportFilter)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-3 text-sm">
                  <option value="all">All students</option>
                  <option value="settled">Settled only</option>
                  <option value="unsettled">Unsettled only</option>
                </select>
                <button
                  type="button"
                  title="Also works as the import template."
                  onClick={() => downloadCsv(taskExportFilename(board.task?.title ?? 'task'), taskExportCsv(board.assignments, statusHook.allowedStatuses, exportFilter))}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"
                >
                  Export CSV
                </button>
                {isMayor && <button type="button" onClick={() => setImportOpen(true)} className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700">Import updates</button>}
                <button type="button" aria-pressed={selectMode} onClick={() => { setSelectMode((value) => !value); setSelectedIds([]); setBulkStatusId('') }} className={`min-h-12 rounded-xl border px-4 text-sm font-semibold ${selectMode ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-300 bg-white text-slate-700'}`}>{selectMode ? 'Exit select mode' : 'Select'}</button>
                {isMayor && <button type="button" onClick={() => setShowStatusDialog(true)} className="flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700"><Plus aria-hidden="true" size={17}/>Add optional status</button>}
              </div>
              <p className="text-xs text-slate-500">Export CSV: Also works as the import template.</p>
            </div>
          </div>
          <label className="mt-4 block max-w-lg text-sm font-medium text-slate-700">
            Filter students
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name or student number" className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 text-base"/>
          </label>
        </div>
      </header>

      <div className="mx-auto max-w-[100rem] px-4 py-5 sm:px-6 lg:px-8">
        {board.assignments.length === 0 && <p className="mb-4 rounded-xl border border-dashed border-slate-300 bg-white p-5 text-sm text-slate-600">No students are assigned to this task.</p>}
        <div className="mb-4"><StatusLegend statuses={statusHook.allowedStatuses}/></div>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={(event) => setDraggedAssignment(board.assignments.find((item) => item.id === String(event.active.id)) ?? null)}
          onDragCancel={() => setDraggedAssignment(null)}
          onDragEnd={handleDragEnd}
        >
          <div className="flex min-h-[50dvh] gap-3 overflow-x-auto pb-5">
            {statusHook.allowedStatuses.map((status) => {
              const statusAssignments = visibleAssignments.filter((assignment) => assignment.status === status.key)
              return (
                <StatusColumn key={status.id} status={status} assignments={statusAssignments}>
                  {statusAssignments.map((assignment) => (
                    <AssignmentCardView
                      key={assignment.id}
                      assignment={assignment}
                      statusDetails={status}
                      selected={selectedIds.includes(assignment.id)}
                      selectMode={selectMode}
                      onSelect={(checked) => setSelectedIds((ids) => checked ? [...ids, assignment.id] : ids.filter((id) => id !== assignment.id))}
                      onOpen={() => { setInitialStatus(undefined); setActiveAssignment(assignment) }}
                      onMove={(statusKey) => moveCard(assignment, statusKey)}
                      moveStatuses={statusHook.allowedStatuses}
                    />
                  ))}
                </StatusColumn>
              )
            })}
          </div>
          <DragOverlay>
            {draggedAssignment && <div className="rounded-xl border border-slate-300 bg-white p-4 shadow-xl"><p className="font-semibold">{draggedAssignment.student.full_name}</p><p className="text-xs text-slate-500">{draggedAssignment.student.student_number}</p></div>}
          </DragOverlay>
        </DndContext>
      </div>

      {selectMode && selectedIds.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white p-3 shadow-2xl sm:p-4">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-slate-800">{selectedIds.length} selected</span>
            <label className="flex min-h-12 flex-1 items-center gap-2 text-sm font-medium text-slate-700">
              Move to…
              <select value={bulkStatusId} onChange={(event) => setBulkStatusId(event.target.value)} className="min-h-12 flex-1 rounded-xl border border-slate-300 px-3">
                <option value="" disabled>Choose status</option>
                {statusHook.allowedStatuses.map((status) => <option key={status.id} value={status.id}>{status.name}</option>)}
              </select>
            </label>
            <button type="button" onClick={() => {
              const target = statusHook.allowedStatuses.find((status) => status.id === bulkStatusId)
              if (!target) {
                showToast('Choose a status first.', 'error')
                return
              }
              if (target.requires_note) {
                showToast('Move assignments to note-required statuses one at a time so each note can be recorded.', 'error')
                return
              }
              void move(selectedIds, target)
            }} className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">Move selected</button>
            <button type="button" onClick={() => setSelectedIds([])} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Clear</button>
          </div>
        </div>
      )}

      {activeAssignment && (
        <AssignmentPanel
          assignment={activeAssignment}
          statuses={statusHook.allowedStatuses}
          profile={profile}
          initialStatusKey={initialStatus}
          onClose={() => { setActiveAssignment(null); setInitialStatus(undefined) }}
          onSave={board.updateAssignment}
        />
      )}

      {showStatusDialog && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/45 p-0 md:items-center md:p-5" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowStatusDialog(false)
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="task-statuses-title" className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl md:rounded-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><h2 id="task-statuses-title" className="text-lg font-semibold text-slate-950">Task statuses</h2><p className="mt-1 text-sm text-slate-600">Enable shared optional statuses or create a status for this task.</p></div>
              <button type="button" aria-label="Close status settings" onClick={() => setShowStatusDialog(false)} className="flex size-11 items-center justify-center rounded-xl hover:bg-slate-100">×</button>
            </div>
            <fieldset className="mt-5">
              <legend className="text-sm font-semibold text-slate-800">Optional statuses</legend>
              <div className="mt-2 space-y-2">
                {statusHook.statuses.filter((status) => status.scope === 'optional').map((status) => (
                  <label key={status.id} className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-3 text-sm">
                    <input type="checkbox" checked={statusHook.enabledOptionalIds.includes(status.id)} onChange={(event) => void toggleOptional(status, event.target.checked)} className="size-5"/>
                    <span className="flex-1"><ItemStatusCapsule status={status}/><span className="ml-2 text-xs text-slate-500">{status.definition}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            {statusHook.statuses.some((status) => status.scope === 'task' && status.task_id === taskId) && (
              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-slate-800">Task-only statuses</legend>
                <ul className="mt-2 space-y-2">
                  {statusHook.statuses.filter((status) => status.scope === 'task' && status.task_id === taskId).map((status) => (
                    <li key={status.id} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-slate-200 px-3"><span><ItemStatusCapsule status={status}/> <span className="text-xs text-slate-500">{status.definition}</span></span><button type="button" aria-label={`Delete ${status.name}`} onClick={async () => {
                      const error = await statusHook.deleteTaskStatus(status.id)
                      if (error) showToast(error, 'error')
                      else showToast('Task-only status deleted.')
                    }} className="flex size-11 items-center justify-center rounded-lg text-rose-700 hover:bg-rose-50"><Trash2 aria-hidden="true" size={17}/></button></li>
                  ))}
                </ul>
              </fieldset>
            )}
            <form onSubmit={(event) => void createStatus(event)} className="mt-6 space-y-3 border-t border-slate-200 pt-5">
              <h3 className="text-sm font-semibold text-slate-800">Create task-only status</h3>
              <label className="block text-sm font-medium">Name<input required maxLength={100} value={newStatusName} onChange={(event) => setNewStatusName(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3"/></label>
              <label className="block text-sm font-medium">Definition<input required value={newStatusDefinition} onChange={(event) => setNewStatusDefinition(event.target.value)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3"/></label>
              <label className="block text-sm font-medium">Color<select value={newStatusColor} onChange={(event) => setNewStatusColor(event.target.value as StatusColor)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3">{(['green','red','yellow','blue','orange','gray','purple','pink'] as const).map((color) => <option key={color} value={color}>{color}</option>)}</select></label>
              <label className="flex min-h-12 items-center gap-3 text-sm"><input type="checkbox" checked={newStatusBlocks} onChange={(event) => setNewStatusBlocks(event.target.checked)} className="size-5"/>Blocks clearance</label>
              <label className="flex min-h-12 items-center gap-3 text-sm"><input type="checkbox" checked={newStatusFollowUp} onChange={(event) => setNewStatusFollowUp(event.target.checked)} className="size-5"/>Needs follow-up</label>
              <button type="submit" disabled={creatingStatus} className="min-h-12 w-full rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-60">{creatingStatus ? 'Creating…' : 'Create status'}</button>
            </form>
          </section>
        </div>
      )}
      {importOpen && board.task && (
        <TaskImportDialog
          taskId={board.task.id}
          taskTitle={board.task.title}
          onClose={() => setImportOpen(false)}
          onImported={() => {
            void board.load()
            showToast('Task updates imported.')
          }}
        />
      )}
      <Toast toast={toast} onDismiss={clearToast}/>
    </main>
  )
}
