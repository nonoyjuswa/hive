import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { AuditLogRow } from '../types/database'

export interface AuditFilters {
  actorId:string; category:string; student:string; from:string; to:string; search:string
}
export function useAuditLogs(filters:AuditFilters) {
  const [rows,setRows] = useState<AuditLogRow[]>([])
  const [loading,setLoading] = useState(true)
  const [error,setError] = useState<string|null>(null)
  const [page,setPage] = useState(0)
  const [hasMore,setHasMore] = useState(false)
  const [count,setCount] = useState(0)
  const load = useCallback(async (nextPage:number) => {
    setLoading(true); setError(null)
    let query = supabase.from('audit_logs')
      .select('*', { count:'exact' })
      .order('created_at',{ascending:false})
    if (filters.actorId) query = query.eq('actor_id',filters.actorId)
    if (filters.category) query = query.eq('category',filters.category)
    if (filters.student.trim()) query = query.ilike('student_name',`%${filters.student.trim()}%`)
    if (filters.from) query = query.gte('created_at',`${filters.from}T00:00:00.000Z`)
    if (filters.to) query = query.lte('created_at',`${filters.to}T23:59:59.999Z`)
    if (filters.search.trim()) query = query.ilike('action_summary',`%${filters.search.trim()}%`)
    const from=nextPage*25
    const {data,error,count} = await query.range(from,from+24)
    if (error) { setError('Unable to load activity history.'); setLoading(false); return }
    setRows((data ?? []) as AuditLogRow[])
    setCount(count ?? 0); setHasMore(from+25<(count ?? 0)); setPage(nextPage); setLoading(false)
  }, [filters])
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void load(0) }, [load])
  return {rows,loading,error,count,hasMore,page,load}
}
