import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { Student } from '../types/database'

export interface MutationResult { ok: boolean; error: string | null }
const EMPTY = 'Not allowed or no longer exists. Refresh and try again.'

export function useStudentsAdmin() {
  const [students, setStudents] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string|null>(null)

  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const { data, error } = await supabase.from('students')
      .select('id, student_number, full_name, is_active, created_at')
      .order('full_name', { ascending: true })
    if (error) { console.error(error); setError('Unable to load students.'); setLoading(false); return }
    setStudents((data ?? []) as Student[]); setLoading(false)
  }, [])
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])

  async function add(full_name: string, student_number: string): Promise<MutationResult> {
    const { data, error } = await supabase.from('students').insert({ full_name, student_number }).select('*').maybeSingle()
    if (error) {
      console.error('Unable to add student:', error)
      if (error.code === '23505') return { ok:false, error:'That student number is already in use. Choose a different number.' }
      if (error.code === '42501') return { ok:false, error:'Only the Mayor can add students.' }
      return { ok:false, error:'The student could not be added. Check the details and try again.' }
    }
    if (!data) return { ok:false, error:EMPTY }
    setStudents((items) => [...items, data as Student].sort((a,b) => a.full_name.localeCompare(b.full_name)))
    return { ok:true, error:null }
  }
  async function edit(id: string, full_name: string, student_number: string): Promise<MutationResult> {
    const { data, error } = await supabase.from('students').update({ full_name, student_number }).eq('id', id).select('*').maybeSingle()
    if (error) {
      console.error('Unable to update student:', error)
      if (error.code === '23505') return { ok:false, error:'That student number is already in use.' }
      return { ok:false, error:'The student could not be updated.' }
    }
    if (!data) return { ok:false, error:EMPTY }
    setStudents((items) => items.map((item) => item.id === id ? data as Student : item))
    return { ok:true, error:null }
  }
  async function setArchived(id: string, is_active: boolean): Promise<MutationResult> {
    const { data, error } = await supabase.from('students').update({ is_active }).eq('id', id).select('*').maybeSingle()
    if (error) { console.error('Unable to archive or restore student:', error); return { ok:false, error:'Not allowed or the student could not be updated.' } }
    if (!data) return { ok:false, error:EMPTY }
    setStudents((items) => items.map((item) => item.id === id ? data as Student : item))
    return { ok:true, error:null }
  }
  async function remove(id: string): Promise<MutationResult> {
    const { data, error } = await supabase.from('students').delete().eq('id', id).select('id').maybeSingle()
    if (error) { console.error('Unable to delete student:', error); return { ok:false, error:'The student could not be deleted.' } }
    if (!data) return { ok:false, error:EMPTY }
    setStudents((items) => items.filter((item) => item.id !== id))
    return { ok:true, error:null }
  }
  return { students, loading, error, load, add, edit, setArchived, remove }
}
