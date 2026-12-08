import { useCallback, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type {
  ClearanceItemImportRow,
  ImportError,
  ImportResult,
  StudentImportRow,
  PenaltyImportRow,
} from '../types/database'
import { parseCsvFile, type CsvImportType } from '../utils/csvParse'
import { buildItemRows, buildPenaltyRows, buildStudentRows } from '../utils/csvNormalize'

export type CsvImportState =
  | 'idle'
  | 'parsed'
  | 'validating'
  | 'ready'
  | 'has-errors'
  | 'importing'
  | 'done'
  | 'failed'

export function useCsvImport() {
  const [state, setState] = useState<CsvImportState>('idle')
  const [rows, setRows] = useState<Array<Record<string, string>>>([])
  const [lineNumbers, setLineNumbers] = useState<number[]>([])
  const [payload, setPayload] = useState<StudentImportRow[] | ClearanceItemImportRow[] | PenaltyImportRow[]>([])
  const [errors, setErrors] = useState<ImportError[]>([])
  const [dryResult, setDryResult] = useState<ImportResult | null>(null)
  const [finalResult, setFinalResult] = useState<ImportResult | null>(null)
  const [updateExisting, setUpdateExisting] = useState(false)
  const [createOrgs, setCreateOrgs] = useState(false)
  const [importType, setImportType] = useState<CsvImportType>('students')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submitLock = useRef(false)

  const reset = useCallback(() => {
    submitLock.current = false
    setIsSubmitting(false)
    setState('idle')
    setRows([])
    setLineNumbers([])
    setPayload([])
    setErrors([])
    setDryResult(null)
    setFinalResult(null)
  }, [])

  const loadFile = useCallback(async (file: File, type: CsvImportType) => {
    setImportType(type)
    setState('validating')
    setFinalResult(null)
    try {
      const parsed = await parseCsvFile(file, type)
      const normalized = type === 'students'
        ? buildStudentRows(parsed.rows, parsed.fileLineNumbers)
        : type === 'items'
          ? buildItemRows(parsed.rows, parsed.fileLineNumbers)
          : buildPenaltyRows(parsed.rows, parsed.fileLineNumbers)
      setRows(parsed.rows)
      setLineNumbers(parsed.fileLineNumbers)
      setPayload(normalized.payload)

      const missingErrors: ImportError[] = parsed.missingHeaders.map((header) => ({
        row: 1,
        message: `Missing required header: ${header}`,
      }))
      const clientErrors = [...missingErrors, ...normalized.errors]

      const rpcName = type === 'students'
        ? 'import_students'
        : type === 'items'
          ? 'import_clearance_items'
          : 'import_penalties'
      const rpcArgs = type === 'students'
        ? {
            p_rows: normalized.payload,
            p_dry_run: true,
            p_update_existing: updateExisting,
          }
        : type === 'items'
          ? {
            p_rows: normalized.payload,
            p_dry_run: true,
            p_create_orgs: createOrgs,
          }
          : {
            p_rows: normalized.payload,
            p_dry_run: true,
          }
      const { data, error } = await supabase.rpc(rpcName, rpcArgs)
      if (error) throw error
      const serverResult = data as ImportResult
      const merged = [...clientErrors, ...serverResult.errors]
        .filter((item, index, all) =>
          all.findIndex((other) => other.row === item.row && other.message === item.message) === index,
        )
        .sort((a, b) => a.row - b.row)
      setErrors(merged)
      setDryResult(serverResult)
      setState(merged.length > 0 ? 'has-errors' : 'ready')
    } catch (caughtError) {
      setErrors([{
        row: 1,
        message: caughtError instanceof Error ? caughtError.message : 'The CSV could not be validated.',
      }])
      setState('failed')
    }
  }, [createOrgs, updateExisting])

  const confirmImport = useCallback(async (): Promise<ImportResult> => {
    if (submitLock.current) throw new Error('An import is already in progress.')
    if (errors.length > 0) throw new Error('Fix the CSV errors before importing.')
    submitLock.current = true
    setIsSubmitting(true)
    setState('importing')
    try {
      const rpcName = importType === 'students'
        ? 'import_students'
        : importType === 'items'
          ? 'import_clearance_items'
          : 'import_penalties'
      const rpcArgs = importType === 'students'
        ? {
            p_rows: payload,
            p_dry_run: false,
            p_update_existing: updateExisting,
          }
        : importType === 'items'
          ? {
            p_rows: payload,
            p_dry_run: false,
            p_create_orgs: createOrgs,
          }
          : {
            p_rows: payload,
            p_dry_run: false,
          }
      const { data, error } = await supabase.rpc(rpcName, rpcArgs)
      if (error) throw error
      const result = data as ImportResult
      setFinalResult(result)
      setState(result.ok ? 'done' : 'has-errors')
      if (!result.ok) setErrors(result.errors)
      return result
    } catch (caughtError) {
      setState('failed')
      throw caughtError
    } finally {
      submitLock.current = false
      setIsSubmitting(false)
    }
  }, [createOrgs, errors, importType, payload, updateExisting])

  return {
    state,
    rows,
    lineNumbers,
    payload,
    errors,
    dryResult,
    finalResult,
    updateExisting,
    setUpdateExisting,
    createOrgs,
    setCreateOrgs,
    importType,
    setImportType,
    isSubmitting,
    loadFile,
    confirmImport,
    reset,
  }
}
