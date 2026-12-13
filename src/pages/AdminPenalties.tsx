import { useCallback, useEffect, useMemo, useState } from 'react'
import Papa from 'papaparse'
import { Download, RefreshCw, Upload } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ConfirmDialog } from '../components/admin/ConfirmDialog'
import { Toast } from '../components/admin/Toast'
import { usePenaltyColumns } from '../hooks/usePenaltyColumns'
import { usePenaltyTiers } from '../hooks/usePenaltyTiers'
import { supabase } from '../lib/supabaseClient'
import type {
  PenaltyColumn,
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
  detectColumns,
  penaltyTemplateHeaders,
  slugifyColumnKey,
  type PenaltyImportError,
  type RawPenaltyMapping,
  type ResolvedUnknownColumn,
  type UnknownPenaltyColumn,
} from '../utils/penaltyImport'
import { parseCsvFile } from '../utils/csvParse'
import { useToast } from '../hooks/useToast'

interface ParsedRawFile {
  rows: string[][]
  headers: string[]
}

interface LastImport {
  imported_at: string
  source_filename: string | null
}

interface UnknownColumnDraft extends UnknownPenaltyColumn {
  decision: 'pending' | 'include' | 'ignore'
  label: string
  kind: PenaltyColumn['kind']
  event_key: string
}

interface NewColumnDraft {
  label: string
  key: string
  kind: PenaltyColumn['kind']
  event_key: string
}

type ConfirmAction =
  | { type: 'import' }
  | { type: 'delete-column'; column: PenaltyColumn }
  | null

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

function guessRawMapping(rows: string[][], columns: PenaltyColumn[]): RawPenaltyMapping {
  const headers = rows[0] ?? []
  const lastNameColumn = guessColumn(headers, /last.?name|surname|family.?name/) ?? 0
  const firstNameColumn = guessColumn(headers, /first.?name|given.?name/) ?? Math.min(1, Math.max(0, headers.length - 1))
  const looksLikeHeader = headers.some((header) => /last.?name|surname|first.?name|given.?name/i.test(header))
  const detected = detectColumns(headers, columns)
  const columnMap = Object.fromEntries(columns.filter((column) => column.is_active).map((column) => {
    const match = detected.matched.find((item) => item.column.key === column.key)
    return [column.key, match?.index ?? null]
  }))
  return {
    firstDataRow: looksLikeHeader ? 2 : 1,
    lastNameColumn,
    firstNameColumn,
    columnMap,
  }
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
  const { columns, events, loading: columnsLoading, error: columnsError, reload: reloadColumns, saveColumn, removeColumn, saveEvents } = usePenaltyColumns()
  const { load: loadTiers } = usePenaltyTiers()
  const { toast, showToast, clearToast } = useToast()
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [sheetUrl, setSheetUrl] = useState('')
  const [tiers, setTiers] = useState<PenaltyTier[]>([])
  const [tierCounts, setTierCounts] = useState<PenaltyTierCounts | null>(null)
  const [lastImport, setLastImport] = useState<LastImport | null>(null)
  const [mode, setMode] = useState<'template' | 'raw'>('template')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [parsingFile, setParsingFile] = useState(false)
  const [fileParsed, setFileParsed] = useState(false)
  const [templateRows, setTemplateRows] = useState<Array<Record<string, string>>>([])
  const [templateHeaders, setTemplateHeaders] = useState<string[]>([])
  const [unknownColumns, setUnknownColumns] = useState<UnknownColumnDraft[]>([])
  const [missingTemplateColumns, setMissingTemplateColumns] = useState<PenaltyColumn[]>([])
  const [rawFile, setRawFile] = useState<ParsedRawFile | null>(null)
  const [mapping, setMapping] = useState<RawPenaltyMapping>({
    firstDataRow: 2,
    lastNameColumn: 0,
    firstNameColumn: 1,
    columnMap: {},
  })
  const [payload, setPayload] = useState<PenaltyImportRow[]>([])
  const [validationErrors, setValidationErrors] = useState<PenaltyImportError[]>([])
  const [result, setResult] = useState<PenaltyImportResult | null>(null)
  const [working, setWorking] = useState(false)
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [columnDrafts, setColumnDrafts] = useState<Record<string, PenaltyColumn>>({})
  const [newColumn, setNewColumn] = useState<NewColumnDraft>({
    label: '',
    key: '',
    kind: 'attendance',
    event_key: '',
  })
  const [newColumnKeyEdited, setNewColumnKeyEdited] = useState(false)
  const [eventDrafts, setEventDrafts] = useState<PenaltyEventSettings[]>([])
  const [eventsDirty, setEventsDirty] = useState(false)
  const [newEventLabel, setNewEventLabel] = useState('')
  const [newRawHeaderIndex, setNewRawHeaderIndex] = useState(0)

  const loadData = useCallback(async () => {
    setLoadError(null)
    try {
      const [settingsResponse, countsResponse, lastResponse, loadedTiers] = await Promise.all([
        supabase.from('penalty_settings').select('sheet_url').eq('id', 1).maybeSingle(),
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

      setSheetUrl(settingsResponse.data.sheet_url ?? '')
      setTierCounts(countsResponse.data as unknown as PenaltyTierCounts)
      setLastImport(lastResponse.data as LastImport | null)
      setTiers(loadedTiers)
    } catch (error) {
      console.error('Unable to load penalty administration data:', error)
      setLoadError('Penalty settings or tier data could not be loaded. Check your connection and account permissions, then try again.')
    }
  }, [loadTiers])

  const refreshData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      await Promise.all([loadData(), reloadColumns()])
    } finally {
      setLoading(false)
    }
  }, [loadData, reloadColumns])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void loadData()
  }, [loadData])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setColumnDrafts(Object.fromEntries(columns.map((column) => [column.id, column])))
  }, [columns])

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    setEventDrafts(events)
    setEventsDirty(false)
  }, [events])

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
    setUnknownColumns([])
    setMissingTemplateColumns([])
    setRawFile(null)
    clearPreview()
  }

  async function handleFile(file: File | undefined) {
    if (!file || parsingFile || working) return
    setSelectedFile(file)
    setFileParsed(false)
    setTemplateRows([])
    setTemplateHeaders([])
    setUnknownColumns([])
    setMissingTemplateColumns([])
    setRawFile(null)
    clearPreview()
    setParsingFile(true)
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('CSV file is larger than 2 MB.')
      const text = (await file.text()).replace(/^\uFEFF/, '')
      if (!text.trim()) throw new Error('The CSV file is empty.')

      if (mode === 'template') {
        const parsed = await parseCsvFile(file)
        const detection = detectColumns(parsed.headers, columns)
        setTemplateRows(parsed.rows)
        setTemplateHeaders(parsed.headers)
        setUnknownColumns(detection.unknown.map((unknown) => ({
          ...unknown,
          decision: 'pending',
          label: unknown.header,
          kind: unknown.suggestedKind,
          event_key: events[0]?.key ?? '',
        })))
        setMissingTemplateColumns(detection.missingActive)
        setRawFile(null)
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
        setMapping(guessRawMapping(rows, columns))
      }
      setFileParsed(true)
    } catch (error) {
      console.error('Unable to parse penalty CSV:', error)
      setTemplateRows([])
      setTemplateHeaders([])
      setUnknownColumns([])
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
    const headers = penaltyTemplateHeaders(columns)
    const sample = headers.map((header, index) => {
      if (index === 0) return 'Example'
      if (index === 1) return 'Student'
      return header.startsWith('offset_') ? 'done' : '0'
    })
    const blankSample = headers.map((_, index) => index < 2 ? ['Sample', 'Learner'][index] : '')
    downloadCsv('penalties-template.csv', toCsv(headers, [sample, blankSample]))
  }

  function updateMapping<K extends keyof RawPenaltyMapping>(key: K, value: RawPenaltyMapping[K]) {
    setMapping((current) => ({ ...current, [key]: value }))
    clearPreview()
  }

  function updateUnknownColumn(index: number, patch: Partial<UnknownColumnDraft>) {
    setUnknownColumns((current) => current.map((column) => (
      column.index === index ? { ...column, ...patch } : column
    )))
    clearPreview()
  }

  function changeEventDraft(key: string, label: string) {
    setEventDrafts((current) => current.map((event) => event.key === key ? { ...event, label } : event))
    setEventsDirty(true)
    clearPreview()
  }

  function addEventDraft() {
    const label = newEventLabel.trim()
    const key = slugifyColumnKey(label)
    if (!label || label.length > 100 || !key || eventDrafts.some((event) => event.key === key)) {
      showToast('Enter a unique event label between 1 and 100 characters.', 'error')
      return
    }
    setEventDrafts((current) => [...current, { key, label }])
    setNewEventLabel('')
    setEventsDirty(true)
    clearPreview()
  }

  function removeEventDraft(key: string) {
    if (columns.some((column) => column.kind === 'attendance' && column.event_key === key)) {
      showToast('Move or remove the attendance columns using this event before deleting it.', 'error')
      return
    }
    setEventDrafts((current) => current.filter((event) => event.key !== key))
    setEventsDirty(true)
    clearPreview()
  }

  async function saveEventDrafts() {
    if (eventDrafts.length === 0 || eventDrafts.some((event) => !event.label.trim() || event.label.trim().length > 100)) {
      showToast('Keep at least one event and give each event a label of 1 to 100 characters.', 'error')
      return
    }
    const uniqueKeys = new Set(eventDrafts.map((event) => event.key))
    if (uniqueKeys.size !== eventDrafts.length) {
      showToast('Event keys must be unique.', 'error')
      return
    }
    setWorking(true)
    const saved = await saveEvents(eventDrafts.map((event) => ({ ...event, label: event.label.trim() })))
    if (!saved.ok) {
      showToast(saved.error ?? 'Penalty events could not be saved.', 'error')
    } else {
      setEventsDirty(false)
      clearPreview()
      showToast('Penalty events saved.')
    }
    setWorking(false)
  }

  async function saveSheetUrl() {
    if (sheetUrl.trim() && !/^https?:\/\/\S+$/i.test(sheetUrl.trim())) {
      showToast('The official sheet URL must start with http:// or https://.', 'error')
      return
    }
    setWorking(true)
    try {
      const { error } = await supabase
        .from('penalty_settings')
        .update({ sheet_url: sheetUrl.trim() || null })
        .eq('id', 1)
      if (error) throw error
      showToast('Penalty sheet URL saved.')
    } catch (error) {
      console.error('Unable to save penalty sheet URL:', error)
      showToast('Penalty sheet URL could not be saved.', 'error')
    } finally {
      setWorking(false)
    }
  }

  async function saveColumnDraft(column: PenaltyColumn) {
    if (!column.label.trim() || column.label.trim().length > 100) {
      showToast('Column labels must contain 1 to 100 characters.', 'error')
      return
    }
    if (column.kind === 'attendance' && !column.event_key) {
      showToast('Choose an event for this attendance column.', 'error')
      return
    }
    setWorking(true)
    const saved = await saveColumn({ ...column, label: column.label.trim() })
    if (!saved.ok) {
      showToast(saved.error ?? 'The penalty column could not be saved.', 'error')
    } else {
      showToast('Penalty column saved.')
      clearPreview()
    }
    setWorking(false)
  }

  async function addColumn(draft: NewColumnDraft = newColumn): Promise<boolean> {
    const label = draft.label.trim()
    const key = draft.key.trim()
    if (!label || label.length > 100 || !/^[a-z][a-z0-9_]{0,39}$/.test(key)) {
      showToast('Enter a 1 to 100 character label and a valid column key.', 'error')
      return false
    }
    if (draft.kind === 'attendance' && !draft.event_key) {
      showToast('Choose an event for this attendance column.', 'error')
      return false
    }
    setWorking(true)
    const saved = await saveColumn({
      key,
      label,
      kind: draft.kind,
      event_key: draft.kind === 'attendance' ? draft.event_key : null,
      sort: Math.max(0, ...columns.map((column) => column.sort)) + 1,
      is_active: true,
    })
    if (!saved.ok) {
      showToast(saved.error ?? 'The penalty column could not be saved.', 'error')
      setWorking(false)
      return false
    }
    setNewColumn({ label: '', key: '', kind: 'attendance', event_key: events[0]?.key ?? '' })
    setNewColumnKeyEdited(false)
    showToast('Penalty column added.')
    clearPreview()
    setWorking(false)
    return true
  }

  async function moveColumn(column: PenaltyColumn, direction: -1 | 1) {
    const ordered = [...columns].sort((a, b) => a.sort - b.sort || a.key.localeCompare(b.key))
    const index = ordered.findIndex((item) => item.id === column.id)
    const other = ordered[index + direction]
    if (!other) return
    setWorking(true)
    const [first, second] = await Promise.all([
      saveColumn({ ...column, sort: other.sort }),
      saveColumn({ ...other, sort: column.sort }),
    ])
    if (!first.ok || !second.ok) {
      showToast(first.error ?? second.error ?? 'The columns could not be reordered.', 'error')
      await reloadColumns()
    } else {
      clearPreview()
    }
    setWorking(false)
  }

  async function handleFileColumnAdd() {
    if (!rawFile) return
    const header = rawFile.headers[newRawHeaderIndex] ?? ''
    const detected = detectColumns([header], columns)
    if (detected.matched.length > 0) {
      showToast('That file column already matches a configured penalty column.', 'error')
      return
    }
    const unknown = detected.unknown[0]
    if (!unknown) return
    const draft: NewColumnDraft = {
      label: header.trim(),
      key: unknown.suggestedKey,
      kind: unknown.suggestedKind,
      event_key: events[0]?.key ?? '',
    }
    const added = await addColumn(draft)
    if (added) {
      setMapping((current) => ({
        ...current,
        columnMap: { ...current.columnMap, [draft.key]: newRawHeaderIndex },
      }))
    }
  }

  const plannedColumns = useMemo(() => unknownColumns
    .filter((column) => column.decision === 'include')
    .map((column) => ({
      key: column.suggestedKey,
      label: column.label.trim(),
      kind: column.kind,
      event_key: column.kind === 'attendance' ? column.event_key : null,
    })), [unknownColumns])

  const unknownChoicesValid = useMemo(() => {
    if (unknownColumns.some((column) => column.decision === 'pending')) return false
    if (unknownColumns.some((column) => column.decision === 'include' && (
      !column.label.trim() || column.label.trim().length > 100 ||
      !column.suggestedKey ||
      (column.kind === 'attendance' && !column.event_key)
    ))) return false
    const keys = plannedColumns.map((column) => column.key)
    return new Set(keys).size === keys.length && keys.every((key) => !columns.some((column) => column.key === key))
  }, [columns, plannedColumns, unknownColumns])

  function buildPayload(): { payload: PenaltyImportRow[]; errors: PenaltyImportError[] } {
    if (mode === 'template') {
      const resolvedUnknown: ResolvedUnknownColumn[] = unknownColumns
        .filter((column) => column.decision === 'include')
        .map((column) => ({
          index: column.index,
          key: column.suggestedKey,
          kind: column.kind,
          label: column.label,
        }))
      return buildRowsFromTemplate(templateRows, templateHeaders, columns, resolvedUnknown)
    }
    if (!rawFile) return { payload: [], errors: [{ row: 1, message: 'Choose a raw CSV file first.' }] }
    return buildRowsFromRaw(rawFile.rows, mapping, columns.filter((column) => column.is_active))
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
    if (mode === 'template' && !unknownChoicesValid) {
      setValidationErrors([{ row: 1, message: 'Include or ignore every new column and complete its settings.' }])
      return
    }
    if (eventsDirty) {
      setValidationErrors([{ row: 1, message: 'Save changed event settings before previewing the import.' }])
      return
    }

    setWorking(true)
    try {
      const { data, error } = await supabase.rpc('import_penalties', {
        p_rows: built.payload,
        p_dry_run: true,
        p_source_filename: selectedFile?.name ?? null,
        p_columns: plannedColumns,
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
        p_columns: plannedColumns,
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
      await Promise.all([loadData(), reloadColumns()])
    } catch (error) {
      console.error('Unable to import penalty data:', error)
      showToast(error instanceof Error ? error.message : 'Penalty import failed.', 'error')
    } finally {
      setWorking(false)
      setConfirmAction(null)
    }
  }

  async function handleConfirm() {
    if (!confirmAction) return
    setConfirmError(null)
    if (confirmAction.type === 'import') {
      await runImport()
      return
    }
    setWorking(true)
    const removed = await removeColumn(confirmAction.column.id)
    if (!removed.ok) {
      setConfirmError(removed.error)
      setWorking(false)
      return
    }
    setConfirmAction(null)
    setWorking(false)
    clearPreview()
    showToast('Penalty column deleted.')
  }

  const maxColumns = useMemo(() => Math.max(0, ...(rawFile?.rows.map((row) => row.length) ?? [])), [rawFile])
  const activeColumns = useMemo(() => columns.filter((column) => column.is_active), [columns])
  const effectiveColumns = useMemo<PenaltyColumn[]>(() => [
    ...columns,
    ...plannedColumns.map((column, index) => ({
      ...column,
      id: `pending-${index}`,
      sort: Math.max(0, ...columns.map((item) => item.sort)) + index + 1,
      is_active: true,
    })),
  ], [columns, plannedColumns])
  const previewRows = useMemo(() => payload.map((row) => {
    const absences = effectiveColumns
      .filter((column) => column.is_active && column.kind === 'attendance')
      .reduce((count, column) => count + (row.cells[column.key] === 1 ? 1 : 0), 0)
    const offsets = effectiveColumns
      .filter((column) => column.is_active && column.kind === 'offset')
      .reduce((count, column) => count + (row.cells[column.key] === true ? 1 : 0), 0)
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
      cost: total === 0 ? 0 : tierCost(tier),
    }
  }), [effectiveColumns, payload, tiers])
  const rowErrors = useMemo(() => {
    const grouped = new Map<number, string[]>()
    for (const error of validationErrors) {
      grouped.set(error.row, [...(grouped.get(error.row) ?? []), error.message])
    }
    return grouped
  }, [validationErrors])
  const fixHint = eventMappingError(validationErrors)
  const unknownReady = mode !== 'template' || unknownChoicesValid
  const canPreview = selectedFile !== null && fileParsed && !parsingFile && !working && !loading &&
    !columnsLoading && !eventsDirty && unknownReady
  const loadMessage = loadError ?? columnsError
  const isLoading = loading || columnsLoading || (tierCounts === null && loadMessage === null)
  const canImport = result?.ok === true && result.dry_run === true && validationErrors.length === 0 && !working
  const columnOptions = Array.from({ length: maxColumns }, (_, index) => ({
    value: index,
    label: `${columnName(index)}${rawFile?.headers[index]?.trim() ? ` — ${rawFile.headers[index].trim()}` : ''}`,
  }))
  const selectColumn = (
    label: string,
    value: number | null,
    onChange: (next: number | null) => void,
    allowNone = true,
  ) => (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <select
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value === '' ? null : Number(event.target.value))}
        className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3"
      >
        {allowNone && <option value="">Not in file</option>}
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

        {loadMessage && (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            <p>{loadMessage}</p>
            <button type="button" onClick={() => void refreshData()} className="min-h-12 rounded-lg bg-white px-4 font-semibold ring-1 ring-rose-200">Try again</button>
          </div>
        )}

        {isLoading ? (
          <div role="status" className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Loading penalty settings and tiers…</div>
        ) : !loadMessage && (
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
                      Use one row per student. For attendance, <strong>0 = present</strong>, <strong>1 = absent</strong>, and blank = present. Any non-negative offset text counts as done; negative markers such as “not”, “no”, “false”, or “0” do not.
                    </p>
                    <button type="button" onClick={downloadTemplate} className="mt-3 flex min-h-12 items-center gap-2 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">
                      <Download aria-hidden="true" size={17} /> Download CSV template
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4 rounded-xl border border-slate-200 p-4">
                    <p className="text-sm leading-6 text-slate-700">Upload the raw CSV, choose the first data row and name columns, then map each active penalty column to a source column.</p>
                    {rawFile && (
                      <>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label className="block text-sm font-medium text-slate-700">
                            First data row
                            <input type="number" min={1} max={rawFile.rows.length} value={mapping.firstDataRow} onChange={(event) => updateMapping('firstDataRow', Number(event.target.value) || 1)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                          </label>
                          {selectColumn('Last-name column', mapping.lastNameColumn, (value) => value !== null && updateMapping('lastNameColumn', value), false)}
                          {selectColumn('First-name column', mapping.firstNameColumn, (value) => value !== null && updateMapping('firstNameColumn', value), false)}
                        </div>
                        <p className="text-xs text-slate-500">
                          Suggested first data row: {guessRawMapping(rawFile.rows, columns).firstDataRow}. Column choices are labeled with spreadsheet letters.
                        </p>
                        <div className="space-y-3">
                          {activeColumns.map((column) => (
                            <label key={column.id} className="grid gap-2 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(220px,1fr)] sm:items-center">
                              <span className="font-medium text-slate-700">
                                {column.label}
                                <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">{column.kind}</span>
                              </span>
                              <select
                                value={mapping.columnMap[column.key] ?? ''}
                                onChange={(event) => updateMapping('columnMap', {
                                  ...mapping.columnMap,
                                  [column.key]: event.target.value === '' ? null : Number(event.target.value),
                                })}
                                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3"
                              >
                                <option value="">Not in file</option>
                                {columnOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                              </select>
                            </label>
                          ))}
                        </div>
                        {rawFile.headers.length > 0 && (
                          <div className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4">
                            <label className="min-w-52 flex-1 text-sm font-medium text-slate-700">
                              Add a new column from the file
                              <select value={newRawHeaderIndex} onChange={(event) => setNewRawHeaderIndex(Number(event.target.value))} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
                                {rawFile.headers.map((header, index) => <option key={index} value={index}>{columnName(index)} — {header || '(blank header)'}</option>)}
                              </select>
                            </label>
                            <button type="button" onClick={() => void handleFileColumnAdd()} disabled={working} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
                              Add column
                            </button>
                          </div>
                        )}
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

                {mode === 'template' && unknownColumns.length > 0 && (
                  <section className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <h3 className="text-sm font-semibold text-amber-950">New columns found in this file</h3>
                    <div className="mt-3 space-y-3">
                      {unknownColumns.map((column) => (
                        <div key={`${column.index}-${column.header}`} className="rounded-lg border border-amber-200 bg-white p-3">
                          <p className="break-all text-sm font-medium text-slate-900">{column.header}</p>
                          <div className="mt-2 flex flex-wrap gap-3">
                            <label className="flex min-h-12 items-center gap-2 text-sm font-medium text-slate-700">
                              <input
                                type="checkbox"
                                checked={column.decision === 'include'}
                                onChange={(event) => updateUnknownColumn(column.index, { decision: event.target.checked ? 'include' : 'pending' })}
                                className="size-4"
                              />
                              Include
                            </label>
                            <button type="button" onClick={() => updateUnknownColumn(column.index, { decision: 'ignore' })} aria-pressed={column.decision === 'ignore'} className={`min-h-12 rounded-lg border px-3 text-sm font-medium ${column.decision === 'ignore' ? 'border-slate-950 bg-slate-100' : 'border-slate-300'}`}>
                              Ignore
                            </button>
                          </div>
                          {column.decision === 'include' && (
                            <div className="mt-3 grid gap-3 sm:grid-cols-2">
                              <label className="block text-sm font-medium text-slate-700">
                                Label
                                <input value={column.label} onChange={(event) => updateUnknownColumn(column.index, { label: event.target.value })} maxLength={100} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                              </label>
                              <label className="block text-sm font-medium text-slate-700">
                                Kind
                                <select value={column.kind} onChange={(event) => updateUnknownColumn(column.index, { kind: event.target.value as PenaltyColumn['kind'], event_key: event.target.value === 'attendance' ? (events[0]?.key ?? '') : '' })} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
                                  <option value="attendance">Attendance</option>
                                  <option value="offset">Offset</option>
                                </select>
                              </label>
                              {column.kind === 'attendance' && (
                                <label className="block text-sm font-medium text-slate-700">
                                  Event
                                  <select value={column.event_key} onChange={(event) => updateUnknownColumn(column.index, { event_key: event.target.value })} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
                                    <option value="">Choose an event</option>
                                    {events.map((event) => <option key={event.key} value={event.key}>{event.label}</option>)}
                                  </select>
                                </label>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {mode === 'template' && missingTemplateColumns.length > 0 && (
                  <p className="mt-3 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
                    Active columns missing from the file are treated as 0 / not done: {missingTemplateColumns.map((column) => column.label).join(', ')}.
                  </p>
                )}

                <button type="button" onClick={() => void runDryRun()} disabled={!canPreview} className="mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50 sm:w-auto">
                  <Upload aria-hidden="true" size={17} /> {working ? 'Validating…' : 'Preview import'}
                </button>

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
                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-5">
                    <div><span className="block text-xs text-slate-500">Would add</span><strong>{result.inserted}</strong></div>
                    <div><span className="block text-xs text-slate-500">Would update</span><strong>{result.updated}</strong></div>
                    <div><span className="block text-xs text-slate-500">Would remove</span><strong>{result.deleted}</strong></div>
                    <div><span className="block text-xs text-slate-500">Rows</span><strong>{payload.length}</strong></div>
                    <div><span className="block text-xs text-slate-500">New columns to be added</span><strong>{plannedColumns.length}</strong></div>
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
                          <th className="px-3 py-2">Offsets done</th>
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
                  <button type="button" onClick={() => { setConfirmError(null); setConfirmAction({ type: 'import' }) }} className="mt-4 min-h-12 w-full rounded-xl bg-rose-700 px-4 text-sm font-semibold text-white hover:bg-rose-800 sm:w-auto">
                    Confirm replacement import
                  </button>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Penalty columns</h2>
                    <p className="mt-1 text-sm text-slate-600">Configure attendance and offset columns used by imports and student totals.</p>
                  </div>
                </div>
                <div className="mt-4 space-y-3">
                  {[...columns].sort((a, b) => a.sort - b.sort || a.key.localeCompare(b.key)).map((column, index, ordered) => {
                    const draft = columnDrafts[column.id] ?? column
                    const usedByAttendance = eventDrafts.some((event) => event.key === draft.event_key) || events.some((event) => event.key === draft.event_key)
                    return (
                      <div key={column.id} className="rounded-xl border border-slate-200 p-3">
                        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(130px,.7fr)_minmax(160px,.8fr)]">
                          <label className="block text-sm font-medium text-slate-700">
                            Label
                            <input value={draft.label} maxLength={100} onChange={(event) => setColumnDrafts((current) => ({ ...current, [column.id]: { ...draft, label: event.target.value } }))} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                          </label>
                          <div className="text-sm font-medium text-slate-700">
                            Kind
                            <p className="mt-1 flex h-12 items-center"><span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize text-slate-700">{draft.kind}</span></p>
                          </div>
                          {draft.kind === 'attendance' && (
                            <label className="block text-sm font-medium text-slate-700">
                              Event
                              <select value={draft.event_key ?? ''} onChange={(event) => setColumnDrafts((current) => ({ ...current, [column.id]: { ...draft, event_key: event.target.value } }))} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
                                <option value="">Choose an event</option>
                                {events.map((event) => <option key={event.key} value={event.key}>{event.label}</option>)}
                              </select>
                            </label>
                          )}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <label className="flex min-h-12 items-center gap-2 text-sm font-medium text-slate-700">
                            <input type="checkbox" checked={draft.is_active} onChange={(event) => setColumnDrafts((current) => ({ ...current, [column.id]: { ...draft, is_active: event.target.checked } }))} className="size-4" />
                            Active
                          </label>
                          <button type="button" onClick={() => void saveColumnDraft(draft)} disabled={working} className="min-h-12 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">Save</button>
                          <button type="button" onClick={() => void moveColumn(column, -1)} disabled={working || index === 0} className="min-h-12 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">Move up</button>
                          <button type="button" onClick={() => void moveColumn(column, 1)} disabled={working || index === ordered.length - 1} className="min-h-12 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 disabled:opacity-50">Move down</button>
                          <button type="button" onClick={() => { setConfirmError(null); setConfirmAction({ type: 'delete-column', column }) }} disabled={working} className="min-h-12 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50">Delete</button>
                          {!usedByAttendance && draft.event_key && <span className="text-xs text-slate-500">Event setting may be removed.</span>}
                        </div>
                      </div>
                    )
                  })}
                </div>

                <form className="mt-5 rounded-xl bg-slate-50 p-4" onSubmit={(event) => { event.preventDefault(); void addColumn() }}>
                  <h3 className="text-sm font-semibold text-slate-900">Add column</h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-slate-700">
                      Label
                      <input value={newColumn.label} maxLength={100} onChange={(event) => {
                        const label = event.target.value
                        setNewColumn((current) => ({ ...current, label, key: newColumnKeyEdited ? current.key : slugifyColumnKey(label) }))
                      }} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                      Key
                      <input value={newColumn.key} maxLength={40} onChange={(event) => { setNewColumnKeyEdited(true); setNewColumn((current) => ({ ...current, key: event.target.value })) }} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <label className="block text-sm font-medium text-slate-700">
                      Kind
                      <select value={newColumn.kind} onChange={(event) => setNewColumn((current) => ({ ...current, kind: event.target.value as PenaltyColumn['kind'], event_key: event.target.value === 'attendance' ? (events[0]?.key ?? '') : '' }))} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
                        <option value="attendance">Attendance</option>
                        <option value="offset">Offset</option>
                      </select>
                    </label>
                    {newColumn.kind === 'attendance' && (
                      <label className="block text-sm font-medium text-slate-700">
                        Event
                        <select value={newColumn.event_key} onChange={(event) => setNewColumn((current) => ({ ...current, event_key: event.target.value }))} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3">
                          <option value="">Choose an event</option>
                          {events.map((event) => <option key={event.key} value={event.key}>{event.label}</option>)}
                        </select>
                      </label>
                    )}
                  </div>
                  <button type="submit" disabled={working} className="mt-3 min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50">Add penalty column</button>
                </form>

                <div className="mt-6 border-t border-slate-200 pt-5">
                  <h3 className="text-base font-semibold text-slate-950">Events</h3>
                  <p className="mt-1 text-sm text-slate-600">Attendance columns must reference an event. Event keys are created from the label and stay stable when renamed.</p>
                  <div className="mt-3 space-y-2">
                    {eventDrafts.map((event) => {
                      const inUse = columns.some((column) => column.kind === 'attendance' && column.event_key === event.key)
                      return (
                        <div key={event.key} className="flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
                          <label className="min-w-52 flex-1 text-sm font-medium text-slate-700">
                            Event label
                            <input value={event.label} maxLength={100} onChange={(change) => changeEventDraft(event.key, change.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 bg-white px-3" />
                          </label>
                          <span className="pb-3 text-xs text-slate-500">{event.key}</span>
                          <button type="button" onClick={() => removeEventDraft(event.key)} disabled={working || inUse} title={inUse ? 'Attendance columns still use this event.' : 'Remove event'} className="min-h-12 rounded-lg border border-rose-200 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50">Remove</button>
                          {inUse && <span className="w-full text-xs text-slate-500">Cannot remove while an attendance column uses this event.</span>}
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <label className="min-w-52 flex-1 text-sm font-medium text-slate-700">
                      New event label
                      <input value={newEventLabel} maxLength={100} onChange={(event) => setNewEventLabel(event.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                    </label>
                    <button type="button" onClick={addEventDraft} disabled={working} className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Add event</button>
                    <button type="button" onClick={() => void saveEventDrafts()} disabled={working || !eventsDirty} className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white disabled:opacity-50">Save events</button>
                  </div>
                </div>
              </section>
            </div>

            <aside className="space-y-5">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-950">Settings</h2>
                    <p className="mt-1 text-sm text-slate-600">Manage the official source sheet URL.</p>
                  </div>
                  <button type="button" onClick={() => void refreshData()} disabled={isLoading || working} aria-label="Refresh penalty data" className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 disabled:opacity-50">
                    <RefreshCw aria-hidden="true" size={17} />
                  </button>
                </div>
                <label className="mt-4 block text-sm font-medium text-slate-700">
                  Official sheet URL
                  <input type="url" value={sheetUrl} onChange={(event) => setSheetUrl(event.target.value)} placeholder="https://..." className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" />
                </label>
                <button type="button" onClick={() => void saveSheetUrl()} disabled={working} className="mt-3 min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">
                  Save URL
                </button>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Last import</h2>
                {lastImport ? (
                  <dl className="mt-3 space-y-2 text-sm">
                    <div><dt className="text-slate-500">Imported</dt><dd className="font-medium text-slate-900">{new Date(lastImport.imported_at).toLocaleString()}</dd></div>
                    <div><dt className="text-slate-500">Filename</dt><dd className="break-all font-medium text-slate-900">{lastImport.source_filename ?? 'Not recorded'}</dd></div>
                  </dl>
                ) : <p className="mt-2 text-sm text-slate-600">No penalty import has been recorded.</p>}
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Individual tier distribution</h2>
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

      {confirmAction && (
        <ConfirmDialog
          title={confirmAction.type === 'import' ? 'Replace all penalty data?' : 'Delete this penalty column?'}
          description={confirmAction.type === 'import'
            ? `This import will replace previous penalty records. It will add ${result?.inserted ?? 0}, update ${result?.updated ?? 0}, and remove ${result?.deleted ?? 0} records from ${selectedFile?.name ?? 'the selected file'}. Clearance assignment statuses may also be updated.`
            : `Delete "${confirmAction.column.label}"? Existing record cells will remain but this column will no longer be configured.`}
          confirmLabel={confirmAction.type === 'import' ? 'Replace penalty data' : 'Delete column'}
          onClose={() => { setConfirmAction(null); setConfirmError(null) }}
          onConfirm={handleConfirm}
          error={confirmError}
        />
      )}
      <Toast toast={toast} onDismiss={clearToast} />
    </main>
  )
}
