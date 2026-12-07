import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { Organization } from '../types/database'
export interface MutationResult { ok:boolean; error:string|null }
const EMPTY = 'Not allowed or no longer exists.'

export function useOrganizations() {
  const [organizations, setOrganizations] = useState<Organization[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string|null>(null)
  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const { data, error } = await supabase.from('organizations').select('id,name,created_at').order('name')
    if (error) { console.error('Unable to load organizations:', error); setError('Unable to load organizations.'); setLoading(false); return }
    setOrganizations((data ?? []) as Organization[]); setLoading(false)
  }, [])
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])

  async function save(name:string, id?:string): Promise<MutationResult> {
    const query = id
      ? supabase.from('organizations').update({ name }).eq('id', id).select('*').maybeSingle()
      : supabase.from('organizations').insert({ name }).select('*').maybeSingle()
    const { data, error } = await query
    if (error) {
      console.error('Unable to save organization:', error)
      if (error.code === '23505') return { ok:false, error:'That organization name is already in use.' }
      return { ok:false, error:'The organization could not be saved.' }
    }
    if (!data) return { ok:false, error:EMPTY }
    const saved = data as Organization
    setOrganizations((items) => id ? items.map((item) => item.id === id ? saved : item) : [...items, saved])
    return { ok:true, error:null }
  }
  async function remove(id:string): Promise<MutationResult> {
    const { data, error } = await supabase.from('organizations').delete().eq('id', id).select('id').maybeSingle()
    if (error) {
      console.error('Unable to delete organization:', error)
      if (error.code === '23503') return { ok:false, error:'This organization cannot be deleted because clearance items still reference it.' }
      return { ok:false, error:'The organization could not be deleted.' }
    }
    if (!data) return { ok:false, error:EMPTY }
    setOrganizations((items) => items.filter((item) => item.id !== id))
    return { ok:true, error:null }
  }
  return { organizations, loading, error, load, save, remove }
}
