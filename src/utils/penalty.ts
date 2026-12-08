import type { PenaltyTier } from '../types/database'

export function findTier(tiers: PenaltyTier[], option: 'individual' | 'group', n: number): PenaltyTier | null {
  if (!Number.isFinite(n) || n < 0) return null
  return tiers.find((tier) =>
    tier.option === option &&
    n >= tier.min_penalties &&
    (tier.max_penalties === null || n <= tier.max_penalties),
  ) ?? null
}

export function tierCost(tier: PenaltyTier | null): number {
  if (!tier) return 0
  return tier.items.reduce((sum, item) => sum + Number(item.qty) * Number(item.unit_price), 0)
}

export function individualCost(tiers: PenaltyTier[], penalties: number): number {
  if (penalties <= 0) return 0
  return tierCost(findTier(tiers, 'individual', penalties))
}

export function groupComparison(tiers: PenaltyTier[], counts: number[]) {
  if (counts.length > 5 || counts.length === 0) return null
  if (counts.some((count) => !Number.isInteger(count) || count < 0)) return null

  const combined = counts.reduce((sum, count) => sum + count, 0)
  if (combined < 3) return null

  const individualTotal = counts.reduce(
    (sum, count) => sum + individualCost(tiers, count),
    0,
  )
  const groupCost = tierCost(findTier(tiers, 'group', combined))
  return {
    combined,
    individualTotal,
    groupCost,
    savings: individualTotal - groupCost,
  }
}
