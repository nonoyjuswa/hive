import { useCallback, useRef, useState } from 'react'
import Papa from 'papaparse'
import { supabase } from '../lib/supabaseClient'
import type { ImportError, TaskImportResult, TaskImportRow } from '../types/database'

export type TaskImportState =
  | 'idle'
  | 'parsed'
  | 'previewing'
  | 'ready'
  | 'has-errors'
  | 'importing'
  | 'done'
  | 'failed'

export function useTaskImport(taskId: string) {
  const [state, setState] = useState<TaskImportState>('idle')
  const [payload, setPayload] = useState<TaskImportRow[]>([])
  const [errors, setErrors] = useState<ImportError[]>([])
  const [dryResult, setDryResult] = useState<TaskImportResult | null>(null)
  const [finalResult, setFinalResult] = useState<TaskImportResult | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const submitLock = useRef(false)

  const reset = useCallback(() => {
    submitLock.current = false
    setIsSubmitting(false)
    setState('idle')
    setPayload([])
    setErrors([])
    setDryResult(null)
    setFinalResult(null)
  }, [])

  const setParsedPayload = useCallback((nextPayload: TaskImportRow[], clientErrors: ImportError[]) => {
    setPayload(nextPayload)
    setErrors(clientErrors)
    setState(clientErrors.length ? 'has-errors' : 'parsed')
  }, [])

  const dryRun = useCallback(async (rows = payload) => {
    if (errors.length) {
      setState('has-errors')
      return null
    }
    setState('previewing')
    try {
      const { data, error } = await supabase.rpc('import_task_updates', {
        p_task_id: taskId,
        p_rows: rows,
        p_dry_run: true,
      })
      if (error) throw error
      const result = data as TaskImportResult
      setDryResult(result)
      setErrors(result.errors ?? [])
      setState(result.errors?.length ? 'has-errors' : 'ready')
      return result
    } catch (caught) {
      setErrors([{
        row: 1,
        message: caught instanceof Error ? caught.message : 'The task updates could not be previewed.',
      }])
      setState('failed')
      return null
    }
  }, [errors, payload, taskId])

  const loadFile = useCallback(async (file: File) => {
    setFinalResult(null)
    if (file.size > 2 * 1024 * 1024) {
      setErrors([{ row: 1, message: 'The CSV file must be 2 MB or smaller.' }])
      setState('failed')
      return
    }
    try {
      const text = (await file.text()).replace(/^\uFEFF/, '')
      const parsed = Papa.parse<string[]>(text, { header: false, skipEmptyLines: true })
      if (parsed.errors.length) throw new Error(parsed.errors[0].message)
      const dataRows = parsed.data.length - 1
      if (dataRows > 2000) throw new Error('A task update import cannot contain more than 2000 data rows.')
      setPayload([])
      setErrors([])
      setState('parsed')
      return parsed.data as string[][]
    } catch (caught) {
      setErrors([{
        row: 1,
        message: caught instanceof Error ? caught.message : 'The CSV could not be read.',
      }])
      setState('failed')
      return null
    }
  }, [])

  const confirmImport = useCallback(async () => {
    if (submitLock.current) throw new Error('An import is already in progress.')
    if (errors.length) throw new Error('Fix the CSV errors before importing.')
    submitLock.current = true
    setIsSubmitting(true)
    setState('importing')
    try {
      const { data, error } = await supabase.rpc('import_task_updates', {
        p_task_id: taskId,
        p_rows: payload,
        p_dry_run: false,
      })
      if (error) throw error
      const result = data as TaskImportResult
      setFinalResult(result)
      setErrors(result.errors ?? [])
      setState(result.errors?.length ? 'has-errors' : 'done')
      return result
    } catch (caught) {
      setState('failed')
      throw caught
    } finally {
      submitLock.current = false
      setIsSubmitting(false)
    }
  }, [errors, payload, taskId])

  return {
    state,
    payload,
    errors,
    dryResult,
    finalResult,
    isSubmitting,
    loadFile,
    setParsedPayload,
    dryRun,
    confirmImport,
    reset,
  }
}
