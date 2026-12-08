import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { MistakeReport, SystemReview } from '../types/database'

export interface ReportStudent {
  id: string
  full_name: string
  student_number: string
}

export interface ReportItem {
  id: string
  title: string
}

export function useReports() {
  const [reports, setReports] = useState<MistakeReport[]>([])
  const [reviews, setReviews] = useState<SystemReview[]>([])
  const [students, setStudents] = useState<ReportStudent[]>([])
  const [items, setItems] = useState<ReportItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [reportResult, reviewResult, studentResult, itemResult] = await Promise.all([
      supabase.from('mistake_reports').select('*').order('created_at', { ascending: false }),
      supabase.from('system_reviews').select('*').order('created_at', { ascending: false }),
      supabase.from('students').select('id, full_name, student_number'),
      supabase.from('clearance_items').select('id, title'),
    ])
    if (reportResult.error || reviewResult.error || studentResult.error || itemResult.error) {
      console.error('Unable to load reports and reviews:', reportResult.error ?? reviewResult.error ?? studentResult.error ?? itemResult.error)
      setError('Unable to load reports and reviews.')
    } else {
      setReports((reportResult.data ?? []) as MistakeReport[])
      setReviews((reviewResult.data ?? []) as SystemReview[])
      setStudents((studentResult.data ?? []) as ReportStudent[])
      setItems((itemResult.data ?? []) as ReportItem[])
    }
    setLoading(false)
  }, [])

  useEffect(() => { void load() }, [load])

  const resolve = useCallback(async (id: string) => {
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      console.error('Unable to verify Mayor session for resolving report:', authError)
      return { ok: false, error: 'Your session could not be verified. Sign in again.' }
    }
    const { error: updateError } = await supabase
      .from('mistake_reports')
      .update({
        status: 'resolved',
        resolved_at: new Date().toISOString(),
        resolved_by: user.id,
      })
      .eq('id', id)
      .eq('status', 'open')
    if (updateError) {
      console.error('Unable to resolve mistake report:', updateError)
      return { ok: false, error: 'The report could not be resolved.' }
    }
    await load()
    return { ok: true, error: null }
  }, [load])

  return { reports, reviews, students, items, loading, error, load, resolve }
}
