import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { PenaltyColumn, PenaltyEventSettings } from '../types/database'

export interface MutationResult {
  ok: boolean
  error: string | null
}

export type PenaltyColumnInput = Omit<PenaltyColumn, 'id'> & { id?: string }

const EMPTY_RESULT: MutationResult = { ok: false, error: 'Not allowed or no longer exists.' }

export function usePenaltyColumns() {
  const [columns, setColumns] = useState<PenaltyColumn[]>([])
  const [events, setEvents] = useState<PenaltyEventSettings[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    const [columnsResult, settingsResult] = await Promise.all([
      supabase.from('penalty_columns').select('*').order('sort'),
      supabase.from('penalty_settings').select('events').eq('id', 1).maybeSingle(),
    ])

    if (columnsResult.error || settingsResult.error) {
      if (columnsResult.error) console.error('Unable to load penalty columns:', columnsResult.error)
      if (settingsResult.error) console.error('Unable to load penalty settings:', settingsResult.error)
      setError('Unable to load penalty columns and settings.')
      setLoading(false)
      return
    }
    if (!settingsResult.data) {
      console.error('Unable to load penalty settings: settings row is missing.')
      setError('Penalty settings are unavailable.')
      setLoading(false)
      return
    }

    setColumns((columnsResult.data ?? []) as PenaltyColumn[])
    setEvents((settingsResult.data.events ?? []) as PenaltyEventSettings[])
    setLoading(false)
  }, [])

  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => { void reload() }, [reload])

  async function saveColumn(column: PenaltyColumnInput): Promise<MutationResult> {
    const { id, ...values } = column
    const result = id
      ? await supabase.from('penalty_columns').update(values).eq('id', id).select('*').maybeSingle()
      : await supabase.from('penalty_columns').insert(values).select('*').maybeSingle()
    if (result.error) {
      console.error('Unable to save penalty column:', result.error)
      if (result.error.code === '23505') return { ok: false, error: 'That column key already exists.' }
      return { ok: false, error: 'The penalty column could not be saved.' }
    }
    if (!result.data) return EMPTY_RESULT
    const saved = result.data as PenaltyColumn
    setColumns((current) => {
      const next = id
        ? current.map((item) => item.id === id ? saved : item)
        : [...current, saved]
      return next.sort((a, b) => a.sort - b.sort)
    })
    return { ok: true, error: null }
  }

  async function removeColumn(id: string): Promise<MutationResult> {
    const { data, error } = await supabase
      .from('penalty_columns')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle()
    if (error) {
      console.error('Unable to delete penalty column:', error)
      return { ok: false, error: 'The penalty column could not be deleted.' }
    }
    if (!data) return EMPTY_RESULT
    setColumns((current) => current.filter((column) => column.id !== id))
    return { ok: true, error: null }
  }

  async function saveEvents(nextEvents: PenaltyEventSettings[]): Promise<MutationResult> {
    const { data, error } = await supabase
      .from('penalty_settings')
      .update({ events: nextEvents })
      .eq('id', 1)
      .select('id')
      .maybeSingle()
    if (error) {
      console.error('Unable to save penalty events:', error)
      return { ok: false, error: 'Penalty events could not be saved.' }
    }
    if (!data) return EMPTY_RESULT
    setEvents(nextEvents)
    return { ok: true, error: null }
  }

  return { columns, events, loading, error, reload, saveColumn, removeColumn, saveEvents }
}
