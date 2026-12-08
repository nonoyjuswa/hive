import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceItem, Student } from '../types/database'

export function useRequirementBoard() {
  const [students, setStudents] = useState<Student[]>([])
  const [items, setItems] = useState<ClearanceItem[]>([])
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refetch = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [studentResult, itemResult, orgResult] = await Promise.all([
      supabase.from('students').select('id, student_number, full_name, last_name, first_name, student_type, is_active, created_at').eq('is_active', true).order('full_name'),
      supabase.from('clearance_items').select('*').eq('item_type', 'requirement').order('title'),
      supabase.from('organizations').select('id, name').order('name'),
    ])
    if (studentResult.error || itemResult.error || orgResult.error) {
      setError('Unable to load the requirement board.')
    } else {
      setStudents((studentResult.data ?? []) as Student[])
      setItems((itemResult.data ?? []) as ClearanceItem[])
      setOrganizations((orgResult.data ?? []) as Array<{ id: string; name: string }>)
    }
    setLoading(false)
  }, [])

  useEffect(() => { void refetch() }, [refetch])

  async function updateStatus(itemId: string, status: ClearanceItem['status'], note: string) {
    if (status === 'exempt' && !note.trim()) return { ok: false, error: 'Exempt items require a note.' }
    const { error: updateError } = await supabase
      .from('clearance_items')
      .update({ status, note: note.trim() || null })
      .eq('id', itemId)
    if (updateError) return { ok: false, error: 'The status could not be updated.' }
    await refetch()
    return { ok: true, error: null }
  }

  async function assignRequirement(input: {
    category: 'student_council' | 'minor_org' | 'class'
    org_id: string | null
    title: string
    description: string
    regularOnly: boolean
  }) {
    const { data, error: rpcError } = await supabase.rpc('assign_requirement', {
      p_category: input.category,
      p_org_id: input.category === 'minor_org' ? input.org_id : null,
      p_item_type: 'requirement',
      p_title: input.title,
      p_description: input.description,
      p_amount: 0,
      p_regular_only: input.regularOnly,
    })
    if (rpcError) return { ok: false, error: 'The requirement could not be assigned.' }
    await refetch()
    return { ok: true, count: Number(data ?? 0), error: null }
  }

  return { students, items, organizations, loading, error, refetch, updateStatus, assignRequirement }
}
