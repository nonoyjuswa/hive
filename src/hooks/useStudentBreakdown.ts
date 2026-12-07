import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { StudentBreakdown } from '../types/database'

interface BreakdownRequest {
  studentId: string | null
  retryNumber: number
  data: StudentBreakdown | null
  error: string | null
}

export function useStudentBreakdown(studentId: string | null) {
  const [retryNumber, setRetryNumber] = useState(0)
  const [request, setRequest] = useState<BreakdownRequest>({
    studentId: null,
    retryNumber: 0,
    data: null,
    error: null,
  })

  const refetch = useCallback(() => {
    setRetryNumber((current) => current + 1)
  }, [])

  useEffect(() => {
    if (!studentId) return
    let cancelled = false

    async function loadBreakdown() {
      try {
        // The RPC is the only public path to private item and balance details.
        const { data: result, error: requestError } = await supabase.rpc(
          'get_student_breakdown',
          { p_student_id: studentId },
        )

        if (requestError) throw requestError
        if (!cancelled) {
          setRequest({
            studentId,
            retryNumber,
            data: (result?.[0] as StudentBreakdown | undefined) ?? null,
            error: null,
          })
        }
      } catch (caughtError) {
        console.error('Unable to load student breakdown:', caughtError)
        if (!cancelled) {
          setRequest({
            studentId,
            retryNumber,
            data: null,
            error:
              'We couldn’t load this student’s details. Check your connection and try again.',
          })
        }
      }
    }

    void loadBreakdown()
    return () => {
      // Ignore a response when the modal has switched to another student.
      cancelled = true
    }
  }, [studentId, retryNumber])

  const requestMatchesCurrentStudent = request.studentId === studentId
  const requestIsCurrent =
    requestMatchesCurrentStudent && request.retryNumber === retryNumber

  return {
    data: requestMatchesCurrentStudent ? request.data : null,
    loading: Boolean(studentId && !requestIsCurrent),
    error: requestMatchesCurrentStudent ? request.error : null,
    refetch,
  }
}
