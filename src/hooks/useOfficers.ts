import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { OfficerPermissions, OfficerRow } from '../types/database'

export interface MutationResult { ok:boolean; error:string|null }
export function useOfficers() {
  const [officers, setOfficers] = useState<OfficerRow[]>([])
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState<string|null>(null)
  const load = useCallback(async () => {
    setLoading(true); setError(null)
    const { data, error } = await supabase.rpc('list_officers')
    if (error) { setError(error.message || 'Unable to load officers.'); setLoading(false); return }
    setOfficers((data ?? []) as OfficerRow[]); setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])
  async function link(email:string, fullName:string, permissions:OfficerPermissions): Promise<MutationResult> {
    const { error } = await supabase.rpc('link_officer', { p_email:email, p_full_name:fullName, p_permissions:permissions })
    if (error) return { ok:false, error:error.message }
    await load(); return { ok:true,error:null }
  }
  async function updatePermissions(id:string, permissions:OfficerPermissions): Promise<MutationResult> {
    const { data,error } = await supabase.from('profiles').update({ permissions }).eq('id',id).select('id').maybeSingle()
    if (error) return { ok:false,error:error.message }
    if (!data) return { ok:false,error:'Not allowed or no longer exists.' }
    await load(); return { ok:true,error:null }
  }
  async function remove(id:string): Promise<MutationResult> {
    const { data,error } = await supabase.from('profiles').delete().eq('id',id).select('id').maybeSingle()
    if (error) return { ok:false,error:error.message }
    if (!data) return { ok:false,error:'Not allowed or no longer exists.' }
    await load(); return { ok:true,error:null }
  }
  return { officers,loading,error,load,link,updatePermissions,remove }
}
