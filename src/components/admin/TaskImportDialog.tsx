import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { ConfirmDialog } from './ConfirmDialog'
import { useTaskImport } from '../../hooks/useTaskImport'
import { buildTaskPayload, guessTaskMapping, type TaskTransferMapping } from '../../utils/taskTransfer'
import { downloadCsv, toCsv } from '../../utils/csvExport'

interface TaskImportDialogProps {
  taskId: string
  taskTitle: string
  onClose: () => void
  onImported: () => void
}

const fields = [
  ['student_number', 'Student number'],
  ['full_name', 'Full name'],
  ['last_name', 'Last name'],
  ['first_name', 'First name'],
  ['status', 'Status'],
  ['amount_paid', 'Amount paid'],
  ['receipt_ref', 'Receipt / reference'],
  ['paid_on', 'Date paid'],
  ['note', 'Note'],
] as const

export function TaskImportDialog({ taskId, taskTitle, onClose, onImported }: TaskImportDialogProps) {
  const importer = useTaskImport(taskId)
  const closeRef = useRef<HTMLButtonElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [rawRows, setRawRows] = useState<string[][]>([])
  const [mapping, setMapping] = useState<TaskTransferMapping>({})
  const [firstDataRow, setFirstDataRow] = useState(2)
  const [sumDuplicates, setSumDuplicates] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmError, setConfirmError] = useState<string | null>(null)

  useEffect(() => {
    closeRef.current?.focus()
  }, [])

  async function chooseFile(nextFile: File | null) {
    setFile(nextFile)
    if (!nextFile) return
    const parsedRows = await importer.loadFile(nextFile)
    if (!parsedRows) return
    setRawRows(parsedRows)
    const headers = parsedRows[0] ?? []
    setMapping(guessTaskMapping(headers))
  }

  function preview() {
    const result = buildTaskPayload(rawRows, mapping, { firstDataRow, sumDuplicates })
    importer.setParsedPayload(result.payload, result.errors)
    if (!result.errors.length) void importer.dryRun(result.payload)
  }

  async function confirmImport() {
    setConfirmError(null)
    try {
      const result = await importer.confirmImport()
      if (result.ok) {
        setConfirmOpen(false)
        onImported()
        onClose()
      } else {
        setConfirmError(result.errors?.[0]?.message ?? 'The import could not be completed.')
      }
    } catch (caught) {
      setConfirmError(caught instanceof Error ? caught.message : 'The import could not be completed.')
    }
  }

  function downloadErrors() {
    downloadCsv(
      `task-import-errors-${taskTitle.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv`,
      toCsv(['row', 'message'], importer.errors.map((error) => [error.row, error.message])),
    )
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-slate-950/45 p-0 md:items-center md:p-5">
      <section role="dialog" aria-modal="true" aria-labelledby="task-import-title" className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl md:rounded-2xl">
        <header className="flex items-start justify-between gap-3">
          <div>
            <h2 id="task-import-title" className="text-xl font-semibold text-slate-950">Import updates for {taskTitle}</h2>
            <p className="mt-1 text-sm text-slate-600">Amount paid is the TOTAL paid to date, not just the latest payment.</p>
          </div>
          <button ref={closeRef} type="button" aria-label="Close import" onClick={onClose} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"><X size={18}/></button>
        </header>

        {!rawRows.length ? (
          <div className="mt-5">
            <label className="block text-sm font-semibold text-slate-800">Choose CSV
              <input type="file" accept=".csv,text/csv" onChange={(event) => void chooseFile(event.target.files?.[0] ?? null)} className="mt-2 block w-full rounded-xl border border-slate-300 p-2 text-sm"/>
            </label>
            {importer.errors.length > 0 && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-900">{importer.errors[0].message}</p>}
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              {fields.map(([field, label]) => (
                <label key={field} className="block text-sm font-medium text-slate-700">{label}
                  <select value={mapping[field] ?? ''} onChange={(event) => setMapping((current) => ({ ...current, [field]: event.target.value === '' ? undefined : Number(event.target.value) }))} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3">
                    <option value="">Not used</option>
                    {rawRows[0].map((header, index) => <option key={index} value={index}>{header || `Column ${index + 1}`}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">First data row
                <input type="number" min={1} max={2001} value={firstDataRow} onChange={(event) => setFirstDataRow(Number(event.target.value) || 1)} className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3"/>
              </label>
              <label className="flex min-h-12 items-end gap-3 pb-1 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={sumDuplicates} onChange={(event) => setSumDuplicates(event.target.checked)} className="mb-3 size-5"/>
                This file lists each payment separately - add them up per student
              </label>
            </div>
            <button type="button" disabled={!file} onClick={preview} className="min-h-12 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">Preview</button>
          </div>
        )}

        {(importer.state === 'ready' || importer.state === 'has-errors' || importer.state === 'previewing') && (
          <section className="mt-6 border-t border-slate-200 pt-5">
            <div className="flex flex-wrap gap-3 text-sm">
              <span className="rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900">Will update: {importer.dryResult?.updated ?? 0}</span>
              <span className="rounded-lg bg-slate-100 px-3 py-2 text-slate-700">Unchanged: {importer.dryResult?.unchanged ?? 0}</span>
            </div>
            {importer.errors.length > 0 && (
              <div className="mt-4">
                <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
                  {importer.errors.map((error, index) => <li key={`${error.row}-${index}`}>Row {error.row}: {error.message}</li>)}
                </ul>
                <button type="button" onClick={downloadErrors} className="mt-3 min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">Download error report CSV</button>
              </div>
            )}
            {importer.dryResult?.preview.length ? (
              <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[44rem] text-left text-sm">
                  <thead className="bg-slate-100"><tr><th className="p-3">Student</th><th className="p-3">Amount paid</th><th className="p-3">Status</th></tr></thead>
                  <tbody>
                    {importer.dryResult.preview.map((row) => (
                      <tr key={row.row} className="border-t border-slate-100">
                        <td className="p-3">{row.student_name}<span className="block text-xs text-slate-500">{row.student_number}</span></td>
                        <td className="p-3">₱{row.old_amount_paid} → ₱{row.new_amount_paid}</td>
                        <td className="p-3">{row.old_status} → {row.new_status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {importer.state === 'ready' && (
              <button type="button" onClick={() => setConfirmOpen(true)} className="mt-5 min-h-12 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white">Import now</button>
            )}
          </section>
        )}

        {confirmOpen && (
          <ConfirmDialog
            title="Import task updates"
            description={`Nothing is saved unless every row is valid. Import the updates for ${taskTitle}?`}
            confirmLabel="Import now"
            onClose={() => setConfirmOpen(false)}
            onConfirm={() => void confirmImport()}
            danger={false}
            error={confirmError}
          />
        )}
      </section>
    </div>
  )
}
