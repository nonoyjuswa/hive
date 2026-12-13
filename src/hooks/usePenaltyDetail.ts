import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { StudentPenaltyDetail } from '../types/database'

export function usePenaltyDetail(studentId: string) {
  const [detail, setDetail] = useState<StudentPenaltyDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const { data, error: rpcError } = await supabase.rpc('get_student_penalty_detail', {
        p_student_id: studentId,
      })
      if (rpcError) throw rpcError
      if (!data) throw new Error('Penalty detail response is empty.')
      const response = data as StudentPenaltyDetail
      if (!response.ok && response.reason === 'not_authorized') {
        setDetail(null)
        return
      }
      if (!response.ok) {
        setDetail(null)
        setError('Penalty details could not be found.')
        return
      }
      setDetail(response)
    } catch (loadError) {
      console.error('Unable to load student penalty details:', loadError)
      setDetail(null)
      setError('Student penalty details could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [studentId])

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void reload() }, [reload])

  return { detail, loading, error, reload }
}
