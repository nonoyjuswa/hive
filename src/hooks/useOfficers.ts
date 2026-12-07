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
    if (error) { console.error('Unable to load officers:', error); setError('Unable to load officers. Please try again.'); setLoading(false); return }
    setOfficers((data ?? []) as OfficerRow[]); setLoading(false)
  }, [])
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load() }, [load])
  async function link(email:string, fullName:string, permissions:OfficerPermissions): Promise<MutationResult> {
    const { error } = await supabase.rpc('link_officer', { p_email:email, p_full_name:fullName, p_permissions:permissions })
    if (error) { console.error('Unable to link officer:', error); return { ok:false, error:'The officer could not be linked. Check the details and try again.' } }
    await load(); return { ok:true,error:null }
  }
  async function updatePermissions(id:string, permissions:OfficerPermissions): Promise<MutationResult> {
    const { data,error } = await supabase.from('profiles').update({ permissions }).eq('id',id).select('id').maybeSingle()
    if (error) { console.error('Unable to update officer scopes:', error); return { ok:false,error:'The officer scopes could not be updated. Try again.' } }
    if (!data) return { ok:false,error:'Not allowed or no longer exists.' }
    await load(); return { ok:true,error:null }
  }
  async function remove(id:string): Promise<MutationResult> {
    const { data,error } = await supabase.from('profiles').delete().eq('id',id).select('id').maybeSingle()
    if (error) { console.error('Unable to remove officer access:', error); return { ok:false,error:'Officer access could not be removed. Try again.' } }
    if (!data) return { ok:false,error:'Not allowed or no longer exists.' }
    await load(); return { ok:true,error:null }
  }
  return { officers,loading,error,load,link,updatePermissions,remove }
}
