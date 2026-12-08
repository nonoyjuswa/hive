import { supabase } from '../lib/supabaseClient'
import { useCallback } from 'react'
import type { PenaltyTier } from '../types/database'

let cachedTiers: PenaltyTier[] | null = null
let pendingRequest: Promise<PenaltyTier[]> | null = null

export function usePenaltyTiers() {
  const load = useCallback(async (): Promise<PenaltyTier[]> => {
    if (cachedTiers) return cachedTiers
    if (!pendingRequest) {
      pendingRequest = Promise.resolve(supabase.rpc('get_penalty_tiers')).then(
        ({ data, error }) => {
          if (error) throw error
          const tiers = (data as unknown as PenaltyTier[] | null) ?? []
          cachedTiers = tiers
          pendingRequest = null
          return tiers
        },
      ).catch((error: unknown) => {
        pendingRequest = null
        throw error
      })
    }
    return await pendingRequest
  }, [])
  return { load }
}
