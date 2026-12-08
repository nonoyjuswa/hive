import { useCallback, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { StudentLookupResult } from '../types/database'

export type LookupState =
  | 'idle'
  | 'loading'
  | 'needs_pin'
  | 'success'
  | 'error'

export function useStudentLookup() {
  const [state, setState] = useState<LookupState>('idle')
  const [result, setResult] = useState<StudentLookupResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [studentNumber, setStudentNumber] = useState('')
  const [lastName, setLastName] = useState('')
  const [pin, setPin] = useState('')

  const clear = useCallback(() => {
    setStudentNumber('')
    setLastName('')
    setPin('')
    setResult(null)
    setError(null)
    setState('idle')
  }, [])

  const lookup = useCallback(async (number: string, surname: string, pinValue: string) => {
    setStudentNumber(number)
    setLastName(surname)
    setPin(pinValue)
    setState('loading')
    setError(null)

    const { data, error: rpcError } = await supabase.rpc('lookup_student', {
      p_student_number: number,
      p_last_name: surname,
      p_pin: pinValue || null,
    })

    if (rpcError) {
      console.error('Unable to look up student:', rpcError)
      setError('We couldn’t complete the lookup. Check your connection and try again.')
      setState('error')
      return
    }

    const response = data as
      | StudentLookupResult
      | { ok: false; reason: 'not_found' | 'bad_pin' | 'locked' | 'pin_required' }
      | null

    if (!response?.ok) {
      const reason = response && 'reason' in response ? response.reason : 'not_found'
      if (reason === 'pin_required') {
        setState('needs_pin')
        return
      }
      setError(
        reason === 'bad_pin'
          ? 'That PIN is incorrect.'
          : reason === 'locked'
            ? 'Too many attempts. Try again in 15 minutes or ask the Mayor.'
            : 'We couldn\'t find a match. Check your student number and last name.',
      )
      setState('error')
      return
    }

    setResult(response)
    setState('success')
  }, [])

  const refresh = useCallback(async () => {
    if (!studentNumber || !lastName) return
    setError(null)
    const { data, error: rpcError } = await supabase.rpc('lookup_student', {
      p_student_number: studentNumber,
      p_last_name: lastName,
      p_pin: pin || null,
    })
    if (rpcError) {
      setError('We couldn’t refresh this record.')
      setState('error')
      return
    }
    const response = data as StudentLookupResult | { ok: false } | null
    if (response?.ok) {
      setResult(response)
      setState('success')
    } else {
      setError('We couldn’t refresh this record.')
      setState('error')
    }
  }, [lastName, lookup, pin, studentNumber])

  return {
    state,
    result,
    error,
    studentNumber,
    lastName,
    pin,
    lookup,
    refresh,
    clear,
  }
}
