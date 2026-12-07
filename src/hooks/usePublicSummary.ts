import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type {
  PublicClassProgress,
  PublicStudentSummary,
} from '../types/database'

export type ClassProgress = PublicClassProgress

async function fetchPublicSummary() {
  // Fetch both public endpoints together so the dashboard refreshes as one unit.
  const [summaryResult, progressResult] = await Promise.all([
    supabase.rpc('get_public_class_summary'),
    supabase.rpc('get_class_progress'),
  ])

  if (summaryResult.error) throw summaryResult.error
  if (progressResult.error) throw progressResult.error

  return {
    students: (summaryResult.data ?? []) as PublicStudentSummary[],
    progress: ((progressResult.data ?? [])[0] as ClassProgress | undefined) ?? {
      cleared_count: 0,
      total_count: 0,
      percent: 0,
    },
  }
}

export function usePublicSummary() {
  const [students, setStudents] = useState<PublicStudentSummary[]>([])
  const [progress, setProgress] = useState<ClassProgress | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)

    try {
      const result = await fetchPublicSummary()
      setStudents(result.students)
      setProgress(result.progress)
      setLastUpdated(new Date())
    } catch (caughtError) {
      console.error('Unable to load public class summary:', caughtError)
      setError(
        'We couldn’t load the class status. Check your connection and try again.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function loadInitialSummary() {
      try {
        const result = await fetchPublicSummary()
        if (cancelled) return
        setStudents(result.students)
        setProgress(result.progress)
        setLastUpdated(new Date())
      } catch (caughtError) {
        console.error('Unable to load public class summary:', caughtError)
        if (!cancelled) {
          setError(
            'We couldn’t load the class status. Check your connection and try again.',
          )
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadInitialSummary()
    return () => {
      cancelled = true
    }
  }, [])

  return { students, progress, loading, error, lastUpdated, refetch }
}
