import { useEffect, useRef, useState } from 'react'
import { Download, Link as LinkIcon, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import { Toast } from '../components/admin/Toast'
import { useCsvImport } from '../hooks/useCsvImport'
import { useExports } from '../hooks/useExports'
import { useToast } from '../hooks/useToast'
import { downloadCsv, timestampedName, toCsv } from '../utils/csvExport'

export default function AdminImportExport() {
  const importFlow = useCsvImport()
  const exportsFlow = useExports()
  const { toast, showToast, clearToast } = useToast()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [dragging, setDragging] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [exporting, setExporting] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // oxlint-disable react-hooks/exhaustive-deps
  useEffect(() => {
    if (selectedFile) {
      void importFlow.loadFile(selectedFile, importFlow.importType)
    }
  }, [
    selectedFile,
    importFlow.importType,
    importFlow.updateExisting,
    importFlow.createOrgs,
    importFlow.loadFile,
  ])
  // oxlint-enable react-hooks/exhaustive-deps

  function chooseFile(file: File | undefined) {
    if (!file) return
    setSelectedFile(file)
  }

  function downloadTemplate() {
    if (importFlow.importType === 'students') {
      downloadCsv(
        'students-template.csv',
        toCsv(
          ['student_number', 'last_name', 'first_name', 'student_type'],
          [
            ['2026-0001', 'Dela Cruz', 'Juan', 'regular'],
            ['2026-0002', 'Santos', 'María', 'irregular'],
          ],
        ),
      )
    } else if (importFlow.importType === 'items') {
      downloadCsv(
        'clearance-items-template.csv',
        toCsv(
          ['student_number', 'category', 'organization', 'item_type', 'title', 'description', 'amount', 'is_settled', 'status', 'note', 'receipt_ref', 'paid_on'],
          [
            ['2026-0001', 'student_council', '', 'fee', 'Organization fee', 'Annual student council fee', 250, 'no', 'lacking', '', '', ''],
            ['2026-0001', 'minor_org', 'Debate Club', 'requirement', 'Submit consent form', '', 0, 'yes', 'complete', 'Submitted', '', ''],
          ],
        ),
      )
    } else {
      downloadCsv(
        'css-penalties-template.csv',
        toCsv(
          ['row','last_name','first_name','absences','u_week','general_assembly','alt_tab','voting_done','designs_prep_done','designs_setup_done'],
          [
            [2,'Dela Cruz','Juan',3,1,1,1,'yes','no','yes'],
            [3,'Santos','María',0,0,0,0,'no','no','no'],
          ],
        ),
      )
    }
  }

  function downloadErrorReport() {
    downloadCsv(
      timestampedName('csv-import-errors'),
      toCsv(
        ['row', 'message'],
        importFlow.errors.map((error) => [error.row, error.message]),
      ),
    )
  }

  async function runImport() {
    try {
      const result = await importFlow.confirmImport()
      showToast(
        `Imported ${result.inserted} added, ${result.updated} updated, ${result.skipped} skipped.`,
      )
    } catch (caughtError) {
      showToast(
        caughtError instanceof Error ? caughtError.message : 'The import failed.',
        'error',
      )
    } finally {
      setConfirmOpen(false)
    }
  }

  async function runExport(name: string, action: () => Promise<number>) {
    setExporting(name)
    try {
      const count = await action()
      showToast(`Exported ${count} ${count === 1 ? 'row' : 'rows'}.`)
    } catch (caughtError) {
      console.error(`Unable to export ${name}:`, caughtError)
      showToast('The export could not be created. Try again.', 'error')
    } finally {
      setExporting(null)
    }
  }

  const canImport = importFlow.errors.length === 0 &&
    (importFlow.state === 'ready' || importFlow.state === 'done') &&
    !importFlow.isSubmitting

  const previewRows = importFlow.payload.slice(0, 10)

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-7xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-500">Administration</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-950">Import / Export</h1>
          </div>
          <Link to="/admin" className="flex min-h-12 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700">
            Back to dashboard
          </Link>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(320px,.75fr)]">
          <details open className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <summary className="flex min-h-16 cursor-pointer items-center px-5 text-lg font-semibold text-slate-950">
              Import
            </summary>
            <div className="border-t border-slate-100 p-5">
              <fieldset>
                <legend className="text-sm font-semibold text-slate-900">1. Choose import type</legend>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <label className={`flex min-h-24 cursor-pointer items-start gap-3 rounded-xl border p-4 ${importFlow.importType === 'students' ? 'border-slate-950 ring-2 ring-slate-950/10' : 'border-slate-200'}`}>
                    <input
                      type="radio"
                      name="import-type"
                      checked={importFlow.importType === 'students'}
                      onChange={() => {
                        importFlow.reset()
                        setSelectedFile(null)
                        importFlow.setUpdateExisting(false)
                        importFlow.setCreateOrgs(false)
                        importFlow.setImportType('students')
                      }}
                      className="mt-1 size-5"
                    />
                    <span>
                      <strong className="block text-sm">Students</strong>
                      <span className="mt-1 block text-xs leading-5 text-slate-600">Recommended first: import names and student numbers.</span>
                    </span>
                  </label>
                  <label className={`flex min-h-24 cursor-pointer items-start gap-3 rounded-xl border p-4 ${importFlow.importType === 'items' ? 'border-slate-950 ring-2 ring-slate-950/10' : 'border-slate-200'}`}>
                    <input
                      type="radio"
                      name="import-type"
                      checked={importFlow.importType === 'items'}
                      onChange={() => {
                        importFlow.reset()
                        setSelectedFile(null)
                        importFlow.setUpdateExisting(false)
                        importFlow.setCreateOrgs(false)
                        importFlow.setImportType('items')
                      }}
                      className="mt-1 size-5"
                    />
                    <span>
                      <strong className="block text-sm">Clearance items</strong>
                      <span className="mt-1 block text-xs leading-5 text-slate-600">Import fees, penalties, and requirements after students.</span>
                    </span>
                  </label>
                  <label className={`flex min-h-24 cursor-pointer items-start gap-3 rounded-xl border p-4 ${importFlow.importType === 'penalties' ? 'border-slate-950 ring-2 ring-slate-950/10' : 'border-slate-200'}`}>
                    <input
                      type="radio"
                      name="import-type"
                      checked={importFlow.importType === 'penalties'}
                      onChange={() => {
                        importFlow.reset()
                        setSelectedFile(null)
                        importFlow.setUpdateExisting(false)
                        importFlow.setCreateOrgs(false)
                        importFlow.setImportType('penalties')
                      }}
                      className="mt-1 size-5"
                    />
                    <span>
                      <strong className="block text-sm">CSS penalties</strong>
                      <span className="mt-1 block text-xs leading-5 text-slate-600">Export the 4B sheet using the clean penalty format.</span>
                    </span>
                  </label>
                </div>
              </fieldset>

              <div className="mt-5">
                <p className="text-sm font-semibold text-slate-900">2. Download template</p>
                <button type="button" onClick={downloadTemplate} className="mt-2 flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                  <Download aria-hidden="true" size={17} /> Download template
                </button>
              </div>

              <div className="mt-5">
                <p className="text-sm font-semibold text-slate-900">3. Choose CSV file</p>
                <div
                  onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setDragging(false)
                    chooseFile(event.dataTransfer.files[0])
                  }}
                  className={`mt-2 rounded-xl border-2 border-dashed p-5 text-center ${dragging ? 'border-slate-950 bg-slate-50' : 'border-slate-300'}`}
                >
                  <input ref={fileInputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => chooseFile(event.target.files?.[0])} />
                  <Upload aria-hidden="true" className="mx-auto text-slate-400" size={22} />
                  <button type="button" onClick={() => fileInputRef.current?.click()} className="mt-2 min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white">
                    Choose .csv file
                  </button>
                  {selectedFile && <p className="mt-2 break-all text-xs text-slate-600">{selectedFile.name}</p>}
                </div>
              </div>

              <fieldset className="mt-5">
                <legend className="text-sm font-semibold text-slate-900">4. Import options</legend>
                {importFlow.importType === 'students' ? (
                  <label className="mt-3 flex min-h-12 items-start gap-3 rounded-xl border border-slate-200 p-3">
                    <input type="checkbox" checked={importFlow.updateExisting} onChange={(event) => importFlow.setUpdateExisting(event.target.checked)} className="mt-0.5 size-5" />
                    <span className="text-sm"><strong>Update existing names</strong><span className="block text-xs leading-5 text-slate-600">Existing student numbers will also become active and receive the CSV name.</span></span>
                  </label>
                ) : importFlow.importType === 'items' ? (
                  <label className="mt-3 flex min-h-12 items-start gap-3 rounded-xl border border-slate-200 p-3">
                    <input type="checkbox" checked={importFlow.createOrgs} onChange={(event) => importFlow.setCreateOrgs(event.target.checked)} className="mt-0.5 size-5" />
                    <span className="text-sm"><strong>Create missing organizations</strong><span className="block text-xs leading-5 text-slate-600">Unknown minor organizations in the CSV will be added automatically.</span></span>
                  </label>
                ) : (
                  <p className="mt-3 text-xs leading-5 text-slate-600">Penalty imports are all-or-nothing and do not create organizations.</p>
                )}
              </fieldset>

              <p className="mt-5 text-xs leading-5 text-slate-500">
                In Google Sheets use File &gt; Download &gt; Comma Separated Values (.csv). Keep one header row.
              </p>

              {importFlow.state !== 'idle' && (
                <section className="mt-5 space-y-4">
                  {importFlow.dryResult && (
                    <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4">
                      <div><span className="block text-xs text-slate-500">Rows found</span><strong>{importFlow.rows.length}</strong></div>
                      <div><span className="block text-xs text-slate-500">Would insert</span><strong>{importFlow.dryResult.inserted}</strong></div>
                      {importFlow.importType === 'students' && <div><span className="block text-xs text-slate-500">Would update</span><strong>{importFlow.dryResult.updated}</strong></div>}
                      <div><span className="block text-xs text-slate-500">Would skip</span><strong>{importFlow.dryResult.skipped}</strong></div>
                    </div>
                  )}

                  {previewRows.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-slate-200">
                      <table className="min-w-[620px] w-full text-left text-xs">
                        <thead className="bg-slate-50"><tr><th className="px-3 py-2">Row</th>{Object.keys(previewRows[0]).filter((key) => key !== 'row').map((key) => <th key={key} className="px-3 py-2">{key}</th>)}</tr></thead>
                        <tbody className="divide-y divide-slate-100">
                          {previewRows.map((row, index) => (
                            <tr key={index}>
                              <td className="px-3 py-2">{String((row as unknown as Record<string, unknown>).row)}</td>
                              {Object.entries(row).filter(([key]) => key !== 'row').map(([key, value]) => <td key={key} className="max-w-48 px-3 py-2">{String(value)}</td>)}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {importFlow.errors.length > 0 && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-rose-950">Fix these errors. Nothing was saved.</p>
                        <button type="button" onClick={downloadErrorReport} className="min-h-12 rounded-lg bg-white px-3 text-sm font-semibold text-rose-800 ring-1 ring-rose-200">Download error report CSV</button>
                      </div>
                      <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto text-sm text-rose-900">
                        {importFlow.errors.map((error, index) => (
                          <li key={`${error.row}-${error.message}-${index}`}><strong>Row {error.row}:</strong> {error.message}</li>
                        ))}
                      </ul>
                      <p className="mt-3 text-sm font-medium text-rose-900">Fix the errors in your file and upload it again. Nothing was saved.</p>
                    </div>
                  )}

                  {importFlow.state === 'done' && importFlow.finalResult && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
                      <p className="font-semibold">Import complete</p>
                      <p className="mt-1">{importFlow.finalResult.inserted} added, {importFlow.finalResult.updated} updated, {importFlow.finalResult.skipped} skipped.</p>
                      <div className="mt-3 flex flex-wrap gap-3">
                        <Link to="/admin/students" className="flex min-h-12 items-center gap-2 rounded-lg bg-white px-3 font-semibold ring-1 ring-emerald-200"><LinkIcon size={16} /> Manage Students</Link>
                        <Link to="/admin/activity" className="flex min-h-12 items-center rounded-lg bg-white px-3 font-semibold ring-1 ring-emerald-200">Activity</Link>
                      </div>
                    </div>
                  )}

                  {canImport && (
                    <button type="button" onClick={() => setConfirmOpen(true)} className="min-h-12 w-full rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white sm:w-auto">
                      Import now
                    </button>
                  )}
                </section>
              )}
            </div>
          </details>

          <details open className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <summary className="flex min-h-16 cursor-pointer items-center px-5 text-lg font-semibold text-slate-950">
              Export
            </summary>
            <div className="grid gap-3 border-t border-slate-100 p-5">
              {[
                ['Cleared Masterlist', 'A clean list of active students who are fully cleared.', exportsFlow.exportClearedMasterlist, true],
                ['Full status report', 'Every active student with remaining items and balance totals.', exportsFlow.exportFullStatusReport, false],
                ['Lackings detail', 'One row for every unsettled fee, penalty, or requirement.', exportsFlow.exportLackingsDetail, false],
                ['All items', 'The complete item database in a format that can be imported again.', exportsFlow.exportAllItems, false],
              ].map(([title, description, action, primary]) => (
                <article key={String(title)} className={`rounded-xl border p-4 ${primary ? 'border-slate-950 bg-slate-950 text-white' : 'border-slate-200'}`}>
                  <h2 className="font-semibold">{String(title)}</h2>
                  <p className={`mt-1 text-xs leading-5 ${primary ? 'text-slate-300' : 'text-slate-600'}`}>{String(description)}</p>
                  <button
                    type="button"
                    disabled={exporting !== null}
                    onClick={() => void runExport(String(title), action as () => Promise<number>)}
                    className={`mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold ${primary ? 'bg-white text-slate-950' : 'border border-slate-300 text-slate-800'}`}
                  >
                    <Download size={17} /> {exporting === title ? 'Creating CSV…' : 'Download'}
                  </button>
                </article>
              ))}
            </div>
          </details>
        </div>
      </div>

      {confirmOpen && (
        <ConfirmDialog
          title="Confirm CSV import"
          description={`This will add ${importFlow.dryResult?.inserted ?? 0}, update ${importFlow.dryResult?.updated ?? 0}, and skip ${importFlow.dryResult?.skipped ?? 0} rows.`}
          confirmLabel="Import now"
          danger={false}
          onClose={() => setConfirmOpen(false)}
          onConfirm={runImport}
        />
      )}
      <Toast toast={toast} onDismiss={clearToast} />
    </main>
  )
}
