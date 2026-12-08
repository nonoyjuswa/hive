import { useCallback, useEffect, useMemo, useState } from 'react'
import Papa from 'papaparse'
import { Download, RefreshCw, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import { Toast } from '../components/admin/Toast'
import { usePenaltyTiers } from '../hooks/usePenaltyTiers'
import { supabase } from '../lib/supabaseClient'
import type {
  PenaltyEventSettings,
  PenaltyImportResult,
  PenaltyImportRow,
  PenaltyTier,
  PenaltyTierCounts,
} from '../types/database'
import { formatPeso } from '../utils/currency'
import { downloadCsv, toCsv } from '../utils/csvExport'
import { findTier, tierCost } from '../utils/penalty'
import {
  buildRowsFromRaw,
  buildRowsFromTemplate,
  PENALTY_TEMPLATE_HEADERS,
  type PenaltyImportError,
  type RawPenaltyMapping,
} from '../utils/penaltyImport'
import { parseCsvFile } from '../utils/csvParse'
import { useToast } from '../hooks/useToast'

const DEFAULT_EVENTS: PenaltyEventSettings[] = [
  { key: 'u_week', label: 'University Week', sessions: [1, 2, 3, 4, 5, 6] },
  { key: 'general_assembly', label: '1st General Assembly', sessions: [7] },
  { key: 'alt_tab', label: 'Alt+Tab', sessions: [8, 9] },
]

interface ParsedRawFile {
  rows: string[][]
  headers: string[]
}

interface LastImport {
  imported_at: string
  source_filename: string | null
}

function isValidEventMapping(events: PenaltyEventSettings[]): boolean {
  const sessions = events.flatMap((event) => event.sessions)
  return events.length === 3 &&
    events.every((event) => event.label.trim().length > 0) &&
    sessions.length === 9 &&
    new Set(sessions).size === 9 &&
    sessions.every((session) => Number.isInteger(session) && session >= 1 && session <= 9)
}

function columnName(index: number): string {
  let number = index + 1
  let label = ''
  while (number > 0) {
    const remainder = (number - 1) % 26
    label = String.fromCharCode(65 + remainder) + label
    number = Math.floor((number - 1) / 26)
  }
  return label
}

function guessColumn(headers: string[], pattern: RegExp): number | null {
  const index = headers.findIndex((header) => pattern.test(header.trim().toLowerCase()))
  return index < 0 ? null : index
}

function guessRawMapping(rows: string[][]): RawPenaltyMapping {
  const headers = rows[0] ?? []
  const lastNameColumn = guessColumn(headers, /last.?name|surname|family.?name/) ?? 0
  const firstNameColumn = guessColumn(headers, /first.?name|given.?name/) ?? Math.min(1, Math.max(0, headers.length - 1))
  const firstAttendanceColumn = guessColumn(headers, /(?:s|session)[ _-]?1(?:[ _-]?(?:in|check.?in))?/) ?? Math.min(2, Math.max(0, headers.length - 1))
  const looksLikeHeader = headers.some((header) => /last.?name|surname|first.?name|given.?name/i.test(header))
  return {
    firstDataRow: looksLikeHeader ? 2 : 1,
    lastNameColumn,
    firstNameColumn,
    firstAttendanceColumn,
    offsetVotingColumn: guessColumn(headers, /vot/),
    offsetDesignsPrepColumn: guessColumn(headers, /design.*prep|prep.*design/),
    offsetDesignsSetupColumn: guessColumn(headers, /design.*setup|setup.*design/),
  }
}

function eventAbsences(row: PenaltyImportRow, events: PenaltyEventSettings[]): number {
  return events.reduce((total, event) => total + event.sessions.reduce((count, session) => (
    count + row.sessions[(session - 1) * 2] + row.sessions[(session - 1) * 2 + 1]
  ), 0), 0)
}

function eventMappingError(errors: Array<{ row: number; message: string }>): string | null {
  return errors.some((error) =>
    error.message.includes('No matching active student') ||
    error.message.includes('More than one matching active student') ||
    error.message.includes('Duplicate student name'),
  )
    ? 'Check spelling against the active student roster and remove duplicate names from the file.'
    : null
}

export default function AdminPenalties() {
  const { load: loadTiers } = usePenaltyTiers()
  const { toast, showToast, clearToast } = useToast()
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [events, setEvents] = useState<PenaltyEventSettings[]>(DEFAULT_EVENTS)
  const [sheetUrl, setSheetUrl] = useState('')
  const [settingsDirty, setSettingsDirty] = useState(false)
  const [tiers, setTiers] = useState<PenaltyTier[]>([])
  const [tierCounts, setTierCounts] = useState<PenaltyTierCounts | null>(null)
  const [lastImport, setLastImport] = useState<LastImport | null>(null)
  const [mode, setMode] = useState<'template' | 'raw'>('template')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [parsingFile, setParsingFile] = useState(false)
  const [fileParsed, setFileParsed] = useState(false)
  const [templateRows, setTemplateRows] = useState<Array<Record<string, string>>>([])
  const [templateHeaders, setTemplateHeaders] = useState<string[]>([])
  const [rawFile, setRawFile] = useState<ParsedRawFile | null>(null)
  const [mapping, setMapping] = useState<RawPenaltyMapping>({
    firstDataRow: 2,
    lastNameColumn: 0,
    firstNameColumn: 1,
    firstAttendanceColumn: 2,
    offsetVotingColumn: null,
    offsetDesignsPrepColumn: null,
    offsetDesignsSetupColumn: null,
  })
  const [payload, setPayload] = useState<PenaltyImportRow[]>([])
  const [validationErrors, setValidationErrors] = useState<PenaltyImportError[]>([])
  const [result, setResult] = useState<PenaltyImportResult | null>(null)
  const [working, setWorking] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const [settingsResponse, countsResponse, lastResponse, loadedTiers] = await Promise.all([
        supabase.from('penalty_settings').select('events,sheet_url').eq('id', 1).maybeSingle(),
        supabase.rpc('penalty_tier_counts'),
        supabase
          .from('penalty_records')
          .select('imported_at,source_filename')
          .order('imported_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        loadTiers(),
      ])
      if (settingsResponse.error) throw settingsResponse.error
      if (countsResponse.error) throw countsResponse.error
      if (lastResponse.error) throw lastResponse.error
      if (!settingsResponse.data) throw new Error('Penalty settings are missing.')

      const settings = settingsResponse.data as unknown as {
        events: PenaltyEventSettings[]
        sheet_url: string | null
      }
      setEvents(settings.events)
      setSheetUrl(settings.sheet_url ?? '')
      setSettingsDirty(false)
      setTierCounts(countsResponse.data as unknown as PenaltyTierCounts)
      setLastImport(lastResponse.data as LastImport | null)
      setTiers(loadedTiers)
    } catch (error) {
      console.error('Unable to load penalty administration data:', error)
      setLoadError('Penalty settings or tier data could not be loaded. Check your connection and account permissions, then try again.')
    }
  }, [loadTiers])

  const refreshData = useCallback(() => {
    setLoading(true)
    setLoadError(null)
    void loadData().finally(() => setLoading(false))
  }, [loadData])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void loadData()
  }, [loadData])

  function clearPreview() {
    setPayload([])
    setValidationErrors([])
    setResult(null)
  }

  function chooseMode(nextMode: 'template' | 'raw') {
    if (parsingFile || working) return
    setMode(nextMode)
    setSelectedFile(null)
    setFileParsed(false)
    setTemplateRows([])
    setTemplateHeaders([])
    setRawFile(null)
    clearPreview()
  }

  async function handleFile(file: File | undefined) {
    if (!file || parsingFile || working) return
    setSelectedFile(file)
    setFileParsed(false)
    setTemplateRows([])
    setTemplateHeaders([])
    setRawFile(null)
    clearPreview()
    setParsingFile(true)
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('CSV file is larger than 2 MB.')
      const text = (await file.text()).replace(/^\uFEFF/, '')
      if (!text.trim()) throw new Error('The CSV file is empty.')

      if (mode === 'template') {
        const parsed = await parseCsvFile(file)
        const missing = PENALTY_TEMPLATE_HEADERS.filter((header) => !parsed.headers.includes(header))
        setTemplateRows(parsed.rows)
        setTemplateHeaders(parsed.headers)
        setRawFile(null)
        if (missing.length > 0) {
          setValidationErrors([{ row: 1, message: `Missing template columns: ${missing.join(', ')}` }])
        }
      } else {
        const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: false })
        if (parsed.errors.length > 0) {
          const firstError = parsed.errors[0]
          throw new Error(`CSV parsing error${firstError.row !== undefined ? ` near row ${firstError.row + 1}` : ''}: ${firstError.message}`)
        }
        const rows = parsed.data.map((row) => row.map((cell) => String(cell ?? '')))
        while (rows.length > 0 && rows[rows.length - 1].every((cell) => !cell.trim())) rows.pop()
        if (rows.length > 2001) throw new Error('CSV file contains more than 2000 data rows.')
        setRawFile({ rows, headers: rows[0] ?? [] })
        setTemplateRows([])
        setTemplateHeaders([])
        setMapping(guessRawMapping(rows))
      }
      setFileParsed(true)
    } catch (error) {
      console.error('Unable to parse penalty CSV:', error)
      setTemplateRows([])
      setTemplateHeaders([])
      setRawFile(null)
      setValidationErrors([{
        row: 1,
        message: error instanceof Error ? error.message : 'The CSV file could not be parsed.',
      }])
    } finally {
      setParsingFile(false)
    }
  }

  function downloadTemplate() {
    const headers = [...PENALTY_TEMPLATE_HEADERS]
    downloadCsv(
      'penalties-4b-template.csv',
      toCsv(headers, [
        ['Example', 'Student', ...Array.from({ length: 18 }, () => 0), 'done', '', ''],
        ['Sample', 'Learner', ...Array.from({ length: 18 }, () => ''), '', '', ''],
      ]),
    )
  }

  function setMappingValue<K extends keyof RawPenaltyMapping>(key: K, value: RawPenaltyMapping[K]) {
    setMapping((current) => ({ ...current, [key]: value }))
    clearPreview()
  }

  function toggleSession(eventKey: PenaltyEventSettings['key'], session: number, checked: boolean) {
    setEvents((current) => current.map((event) => {
      if (checked) {
        return {
          ...event,
          sessions: event.key === eventKey
            ? [...new Set([...event.sessions, session])].sort((a, b) => a - b)
            : event.sessions.filter((value) => value !== session),
        }
      }
      if (event.key !== eventKey) return event
      return { ...event, sessions: event.sessions.filter((value) => value !== session) }
    }))
    setSettingsDirty(true)
    clearPreview()
  }

  async function saveSettings() {
    if (!isValidEventMapping(events)) {
      showToast('Assign each of sessions 1 through 9 to exactly one event.', 'error')
      return
    }
    if (sheetUrl.trim() && !/^https?:\/\/\S+$/i.test(sheetUrl.trim())) {
      showToast('The official sheet URL must start with http:// or https://.', 'error')
      return
    }
    setWorking(true)
    try {
      const { error } = await supabase
        .from('penalty_settings')
        .update({ events, sheet_url: sheetUrl.trim() || null })
        .eq('id', 1)
      if (error) throw error
      setSettingsDirty(false)
      showToast('Penalty settings saved.')
      clearPreview()
      await loadData()
    } catch (error) {
      console.error('Unable to save penalty settings:', error)
      showToast('Penalty settings could not be saved.', 'error')
    } finally {
      setWorking(false)
    }
  }

  function buildPayload(): { payload: PenaltyImportRow[]; errors: PenaltyImportError[] } {
    if (mode === 'template') {
      const missing = PENALTY_TEMPLATE_HEADERS.filter((header) => !templateHeaders.includes(header))
      if (missing.length > 0) {
        return { payload: [], errors: [{ row: 1, message: `Missing template columns: ${missing.join(', ')}` }] }
      }
      return buildRowsFromTemplate(templateRows)
    }
    if (!rawFile) return { payload: [], errors: [{ row: 1, message: 'Choose a raw CSV file first.' }] }
    return buildRowsFromRaw(rawFile.rows, mapping)
  }

  async function runDryRun() {
    const built = buildPayload()
    setPayload(built.payload)
    setValidationErrors(built.errors)
    setResult(null)
    if (built.errors.length > 0) return
    if (built.payload.length === 0) {
      setValidationErrors([{ row: 1, message: 'The file contains no student rows.' }])
      return
    }
    if (!isValidEventMapping(events)) {
      setValidationErrors([{ row: 1, message: 'Assign each of sessions 1 through 9 to exactly one event before previewing.' }])
      return
    }
    if (settingsDirty) {
      setValidationErrors([{ row: 1, message: 'Save changed event settings before previewing so the preview matches the import.' }])
      return
    }

    setWorking(true)
    try {
      const { data, error } = await supabase.rpc('import_penalties', {
        p_rows: built.payload,
        p_dry_run: true,
        p_source_filename: selectedFile?.name ?? null,
      })
      if (error) throw error
      const dryResult = data as PenaltyImportResult
      setResult(dryResult)
      setValidationErrors(dryResult.errors ?? [])
    } catch (error) {
      console.error('Unable to preview penalty import:', error)
      setValidationErrors([{
        row: 1,
        message: error instanceof Error ? error.message : 'Penalty import preview failed.',
      }])
    } finally {
      setWorking(false)
    }
  }

  async function runImport() {
    if (!selectedFile || !result?.ok || result.dry_run !== true) return
    setWorking(true)
    try {
      const { data, error } = await supabase.rpc('import_penalties', {
        p_rows: payload,
        p_dry_run: false,
        p_source_filename: selectedFile.name,
      })
      if (error) throw error
      const imported = data as PenaltyImportResult
      if (!imported.ok) {
        setValidationErrors(imported.errors)
        showToast('The import was rejected. No penalty records were replaced.', 'error')
        return
      }
      setResult(imported)
      showToast(`Import complete: ${imported.inserted} added, ${imported.updated} updated, ${imported.deleted} removed.`)
      await loadData()
    } catch (error) {
      console.error('Unable to import penalty data:', error)
      showToast(error instanceof Error ? error.message : 'Penalty import failed.', 'error')
    } finally {
      setWorking(false)
      setConfirmOpen(false)
    }
  }

  const maxColumns = useMemo(() => Math.max(0, ...(rawFile?.rows.map((row) => row.length) ?? [])), [rawFile])
  const previewRows = useMemo(() => payload.map((row) => {
    const absences = eventAbsences(row, events)
    const offsets = Number(row.offset_voting) + Number(row.offset_designs_prep) + Number(row.offset_designs_setup)
    const total = Math.max(0, absences - offsets)
    const tier = findTier(tiers, 'individual', total)
    return {
      row,
      absences,
      offsets,
      total,
      tierLabel: tier
        ? `${tier.min_penalties}${tier.max_penalties === null ? '+' : tier.max_penalties === tier.min_penalties ? '' : `-${tier.max_penalties}`}`
        : total === 0 ? '0' : 'Not set',
      hasTier: tier !== null,
      cost: tierCost(tier),
    }
  }), [events, payload, tiers])
  const rowErrors = useMemo(() => {
    const grouped = new Map<number, string[]>()
    for (const error of validationErrors) {
      grouped.set(error.row, [...(grouped.get(error.row) ?? []), error.message])
    }
    return grouped
  }, [validationErrors])
  const fixHint = eventMappingError(validationErrors)
  const canPreview = selectedFile !== null && fileParsed && !parsingFile && !working && !loading && !settingsDirty
  const isLoading = loading || (tierCounts === null && loadError === null)
  const canImport = result?.ok === true && result.dry_run === true && validationErrors.length === 0 && !working

  const columnOptions = Array.from({ length: maxColumns }, (_, index) => ({
    value: index,
    label: `${columnName(index)}${rawFile?.headers[index]?.trim() ? ` — ${rawFile.headers[index].trim()}` : ''}`,
  }))
  const selectColumn = (
    label: string,
    value: number | null,
    onChange: (next: number | null) => void,
  ) => (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <select
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
        className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3"
      >
        {label.toLowerCase().includes('offset') && <option value="">Not included</option>}
        {columnOptions.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  )

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50 px-4 pb-10 pt-6 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-slate-500">Administration</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-950">CSS penalties</h1>
          </div>
          <Link to="/admin" className="flex min-h-12 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700">
            Back to dashboard
          </Link>
        </header>

        {loadError && (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <p>{loadError}</p>
            <button type="button" onClick={refreshData} className="min-h-12 rounded-lg bg-white px-4 font-semibold ring-1 ring-rose-200">Try again</button>
          </div>
        )}

        {isLoading ? (
          <div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading penalty settings and tiers…</div>
        ) : !loadError && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(320px,.6fr)]">
            <div className="space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">1. Import attendance</h2>
                <p className="mt-1 text-sm text-slate-600">A confirmed import replaces all previous penalty data. Preview first; nothing is changed until you confirm.</p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <button type="button" onClick={() => chooseMode('template')} disabled={parsingFile || working} aria-pressed={mode === 'template'} className={`min-h-16 rounded-xl border p-3 text-left text-sm font-semibold disabled:opacity-50 ${mode === 'template' ? 'border-slate-950 bg-slate-50' : 'border-slate-200'}`}>
                    Use the penalty template
                  </button>
                  <button type="button" onClick={() => chooseMode('raw')} disabled={parsingFile || working} aria-pressed={mode === 'raw'} className={`min-h-16 rounded-xl border p-3 text-left text-sm font-semibold disabled:opacity-50 ${mode === 'raw' ? 'border-slate-950 bg-slate-50' : 'border-slate-200'}`}>
                    My file is the raw sheet export
                  </button>
                </div>

                {mode === 'template' ? (
                  <div className="mt-4 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm leading-6 text-slate-700">
                      Use one row per student. For each attendance cell, <strong>0 = present</strong>, <strong>1 = absent</strong>, and blank = present. Any non-negative offset text counts as done; negative markers such as “not”, “no”, “false”, or “0” do not.
                    </p>
                    <button type="button" onClick={downloadTemplate} className="mt-3 flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">
                      <Download aria-hidden="true" size={17} /> Download CSV template
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm leading-6 text-slate-700">
                      Upload the raw CSV, then map its name, attendance, and offset columns. Each session has an in/out pair, ordered from session 1 through 9.
                    </p>
                    {rawFile && (
                      <>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-sm font-medium text-slate-700">
                            First data row
                            <input type="number" min={1} max={rawFile.rows.length} value={mapping.firstDataRow} onChange={(event) => setMappingValue('firstDataRow', Number(event.target.value) || 1)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                          </label>
                          {selectColumn('Last-name column', mapping.lastNameColumn, (value) => value !== null && setMappingValue('lastNameColumn', value))}
                          {selectColumn('First-name column', mapping.firstNameColumn, (value) => value !== null && setMappingValue('firstNameColumn', value))}
                          {selectColumn('First attendance column (session 1 in)', mapping.firstAttendanceColumn, (value) => value !== null && setMappingValue('firstAttendanceColumn', value))}
                          {selectColumn('Voting offset column', mapping.offsetVotingColumn, (value) => setMappingValue('offsetVotingColumn', value))}
                          {selectColumn('Design prep offset column', mapping.offsetDesignsPrepColumn, (value) => setMappingValue('offsetDesignsPrepColumn', value))}
                          {selectColumn('Design setup offset column', mapping.offsetDesignsSetupColumn, (value) => setMappingValue('offsetDesignsSetupColumn', value))}
                        </div>
                          <p className="text-xs text-slate-500">
                            Suggested first data row: {guessRawMapping(rawFile.rows).firstDataRow}. Column choices are labeled with spreadsheet letters.
                          </p>
                      </>
                    )}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    disabled={parsingFile || working}
                    onChange={(event) => void handleFile(event.target.files?.[0])}
                    className="block min-h-12 max-w-full text-sm text-slate-700 file:mr-3 file:min-h-12 file:rounded-xl file:border-0 file:bg-slate-950 file:px-4 file:text-sm file:font-semibold file:text-white"
                  />
                  {parsingFile ? <span role="status" className="text-sm text-slate-600">Reading CSV…</span> : selectedFile && <span className="break-all text-sm text-slate-600">{selectedFile.name}</span>}
                </div>

                {mode === 'raw' && rawFile && (
                  <section className="mt-5 rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-900">Which sessions belong to each event?</h3>
                    <p className="mt-1 text-xs text-slate-600">Each of sessions 1 through 9 must be assigned to exactly one event.</p>
                    <div className="mt-3 grid gap-4 sm:grid-cols-3">
                      {events.map((event) => (
                        <fieldset key={event.key} className="rounded-xl bg-slate-50 p-3">
                          <legend className="px-1 text-sm font-semibold text-slate-800">{event.label}</legend>
                          <div className="mt-2 grid grid-cols-3 gap-2">
                            {Array.from({ length: 9 }, (_, index) => index + 1).map((session) => (
                              <label key={session} className="flex min-h-11 items-center gap-2 rounded-lg bg-white px-2 text-sm">
                                <input type="checkbox" checked={event.sessions.includes(session)} onChange={(change) => toggleSession(event.key, session, change.target.checked)} className="size-4" />
                                S{session}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ))}
                    </div>
                    <button type="button" onClick={() => void saveSettings()} disabled={working || !isValidEventMapping(events)} className="mt-3 min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
                      Save event settings
                    </button>
                  </section>
                )}

                <button type="button" onClick={() => void runDryRun()} disabled={!canPreview} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
                  <Upload aria-hidden="true" size={17} /> {working ? 'Validating…' : 'Preview import'}
                </button>
                {settingsDirty && <p className="mt-2 text-sm text-amber-900">Save changed settings before previewing the import.</p>}

                {validationErrors.length > 0 && (
                  <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4">
                    <p className="text-sm font-semibold text-rose-950">Review the file and fix these issues.</p>
                    {fixHint && <p className="mt-1 text-sm text-rose-900">{fixHint}</p>}
                    <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-sm text-rose-900">
                      {validationErrors.slice(0, 200).map((error, index) => (
                        <li key={`${error.row}-${error.message}-${index}`}><strong>Row {error.row}:</strong> {error.message}</li>
                      ))}
                    </ul>
                    {result?.errors_truncated && <p className="mt-2 text-xs text-rose-900">Only the first 200 errors are shown.</p>}
                    <p className="mt-2 text-sm font-medium text-rose-900">Nothing was saved.</p>
                  </div>
                )}

                {result && (
                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4">
                    <div><span className="block text-xs text-slate-500">Would add</span><strong>{result.inserted}</strong></div>
                    <div><span className="block text-xs text-slate-500">Would update</span><strong>{result.updated}</strong></div>
                    <div><span className="block text-xs text-slate-500">Would remove</span><strong>{result.deleted}</strong></div>
                    <div><span className="block text-xs text-slate-500">Rows</span><strong>{payload.length}</strong></div>
                  </div>
                )}

                {previewRows.length > 0 && (
                  <div className="mt-4 max-h-[34rem] overflow-auto rounded-xl border border-slate-200">
                    <table className="min-w-[850px] w-full text-left text-xs">
                      <thead className="sticky top-0 bg-slate-50">
                        <tr>
                          <th className="px-3 py-2">Row</th>
                          <th className="px-3 py-2">Student</th>
                          <th className="px-3 py-2">Absences</th>
                          <th className="px-3 py-2">Offsets</th>
                          <th className="px-3 py-2">Total</th>
                          <th className="px-3 py-2">Individual tier</th>
                          <th className="px-3 py-2">Estimated cost</th>
                          <th className="px-3 py-2">Validation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {previewRows.map((preview) => {
                          const messages = rowErrors.get(preview.row.row) ?? []
                          return (
                            <tr key={preview.row.row} className={messages.length ? 'bg-rose-50' : ''}>
                              <td className="px-3 py-2">{preview.row.row}</td>
                              <td className="px-3 py-2">{preview.row.last_name}, {preview.row.first_name}</td>
                              <td className="px-3 py-2">{preview.absences}</td>
                              <td className="px-3 py-2">{preview.offsets}</td>
                              <td className="px-3 py-2">{preview.total}</td>
                              <td className="px-3 py-2">{preview.tierLabel}</td>
                              <td className="px-3 py-2">{preview.hasTier ? formatPeso(preview.cost) : preview.total === 0 ? formatPeso(0) : 'Unavailable'}</td>
                              <td className="max-w-64 px-3 py-2 text-rose-900">{messages.join(' ') || 'OK'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {canImport && (
                  <button type="button" onClick={() => setConfirmOpen(true)} className="mt-4 min-h-12 w-full rounded-xl bg-rose-700 px-4 text-sm font-semibold text-white hover:bg-rose-800 sm:w-auto">
                    Confirm replacement import
                  </button>
                )}
              </section>
            </div>

            <aside className="space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">2. Event settings</h2>
                    <p className="mt-1 text-sm text-slate-600">Set events in the raw export wizard, or update the official URL here.</p>
                  </div>
                  <button type="button" onClick={refreshData} disabled={isLoading || working} aria-label="Refresh penalty data" className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 disabled:opacity-50">
                    <RefreshCw aria-hidden="true" size={17} />
                  </button>
                </div>
                <ul className="mt-4 space-y-2 text-sm text-slate-700">
                  {events.map((event) => (
                    <li key={event.key} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                      <span>{event.label}</span>
                      <span className="shrink-0 text-slate-500">Sessions {event.sessions.join(', ')}</span>
                    </li>
                  ))}
                </ul>
                <label className="mt-4 block text-sm font-medium text-slate-700">
                  Official sheet URL
                  <input type="url" value={sheetUrl} onChange={(event) => { setSheetUrl(event.target.value); setSettingsDirty(true); clearPreview() }} placeholder="https://..." className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                </label>
                <button type="button" onClick={() => void saveSettings()} disabled={working} className="mt-3 min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
                  Save settings
                </button>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">3. Last import</h2>
                {lastImport ? (
                  <dl className="mt-3 space-y-2 text-sm">
                    <div><dt className="text-slate-500">Imported</dt><dd className="font-medium text-slate-900">{new Date(lastImport.imported_at).toLocaleString()}</dd></div>
                    <div><dt className="text-slate-500">Filename</dt><dd className="break-all font-medium text-slate-900">{lastImport.source_filename ?? 'Not recorded'}</dd></div>
                  </dl>
                ) : <p className="mt-2 text-sm text-slate-600">No penalty import has been recorded.</p>}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">4. Individual tier distribution</h2>
                {tierCounts ? (
                  <div className="mt-3 space-y-2 text-sm">
                    <p className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2"><span>Zero penalties</span><strong>{tierCounts.zero_penalty_count}</strong></p>
                    {tierCounts.tiers.map((tier) => (
                      <p key={tier.id} className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                        <span>{tier.min_penalties}{tier.max_penalties === null ? '+' : `-${tier.max_penalties}`} penalties</span>
                        <strong>{tier.count}</strong>
                      </p>
                    ))}
                  </div>
                ) : <p className="mt-2 text-sm text-slate-600">Tier counts are unavailable.</p>}
              </section>
            </aside>
          </div>
        )}
      </div>

      {confirmOpen && (
        <ConfirmDialog
          title="Replace all penalty data?"
          description={`This import will replace previous penalty records. It will add ${result?.inserted ?? 0}, update ${result?.updated ?? 0}, and remove ${result?.deleted ?? 0} records from ${selectedFile?.name ?? 'the selected file'}. Clearance assignment statuses may also be updated.`}
          confirmLabel="Replace penalty data"
          onClose={() => setConfirmOpen(false)}
          onConfirm={runImport}
        />
      )}
      <Toast toast={toast} onDismiss={clearToast} />
    </main>
  )
}
