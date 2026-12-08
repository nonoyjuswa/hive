import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceItem, Student } from '../types/database'

interface StudentRequest {
  studentId: string
  requestNumber: number
  student: Student | null
  items: ClearanceItem[]
  error: string | null
}

export function useAdminStudent(studentId: string | undefined) {
  const [requestNumber, setRequestNumber] = useState(0)
  const [request, setRequest] = useState<StudentRequest | null>(null)

  const refetch = useCallback(() => {
    setRequestNumber((number) => number + 1)
  }, [])

  useEffect(() => {
    if (!studentId) return
    const activeStudentId = studentId
    let cancelled = false

    async function loadStudent() {
      try {
        const [studentResult, itemResult] = await Promise.all([
          supabase
            .from('students')
            .select('id,student_number,full_name,last_name,first_name,student_type,is_active,created_at')
            .eq('id', activeStudentId)
            .maybeSingle(),
          supabase
            .from('clearance_items')
            .select('*')
            .eq('student_id', activeStudentId)
            .order('created_at', { ascending: true }),
        ])
        if (studentResult.error) throw studentResult.error
        if (itemResult.error) throw itemResult.error
        if (cancelled) return

        const student = (studentResult.data as Student | null) ?? null
        setRequest({
          studentId: activeStudentId,
          requestNumber,
          student: student?.is_active ? student : null,
          items: (itemResult.data ?? []) as ClearanceItem[],
          error: student?.is_active ? null : 'This student was not found or is no longer active.',
        })
      } catch (caught) {
        console.error('Unable to load admin student assignments:', caught)
        if (!cancelled) {
          setRequest({
            studentId: activeStudentId,
            requestNumber,
            student: null,
            items: [],
            error: 'Unable to load student assignments. Check your connection or account permissions and try again.',
          })
        }
      }
    }

    void loadStudent()
    return () => { cancelled = true }
  }, [studentId, requestNumber])

  const currentRequest = request !== null && request.studentId === studentId && request.requestNumber === requestNumber
    ? request
    : null
  const loading = Boolean(studentId && !currentRequest)

  return {
    student: currentRequest?.student ?? null,
    items: currentRequest?.items ?? [],
    loading,
    error: currentRequest?.error ?? (studentId ? null : 'This student was not found.'),
    refetch,
  }
}
