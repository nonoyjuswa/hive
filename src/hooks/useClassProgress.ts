import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { PublicClassProgress } from '../types/database'

export function useClassProgress() {
  const [progress, setProgress] = useState<PublicClassProgress | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    const { data, error: rpcError } = await supabase.rpc('get_class_progress')
    if (rpcError) {
      console.error('Unable to load class progress:', rpcError)
      setError('We couldn’t load the class status.')
    } else {
      const row = (data as PublicClassProgress[] | null)?.[0] ?? {
        cleared_count: 0,
        total_count: 0,
        percent: 0,
      }
      setProgress(row)
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    void refetch()
  }, [refetch])

  return { progress, loading, error, refetch }
}
