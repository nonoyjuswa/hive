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

  const individualTiers = counts.map((count) => (
    count === 0 ? null : findTier(tiers, 'individual', count)
  ))
  if (individualTiers.some((tier, index) => counts[index] > 0 && tier === null)) return null
  const groupTier = findTier(tiers, 'group', combined)
  if (!groupTier) return null

  const individualTotal = individualTiers.reduce(
    (sum, tier) => sum + tierCost(tier),
    0,
  )
  const groupCost = tierCost(groupTier)
  return {
    combined,
    individualTotal,
    groupCost,
    savings: individualTotal - groupCost,
  }
}

export const MIN_PENALTIES_FOR_GROUP_GUIDE = 2

export function groupGuide(
  tiers: PenaltyTier[],
  penalties: number,
  maxSize = 5,
): Array<{ size: number; combined: number; individualTotal: number; groupCost: number; savings: number; perPerson: number }> {
  if (penalties < MIN_PENALTIES_FOR_GROUP_GUIDE || tiers.length === 0) return []
  const individualTotal = individualCost(tiers, penalties)
  if (individualTotal <= 0) return []

  const result: Array<{ size: number; combined: number; individualTotal: number; groupCost: number; savings: number; perPerson: number }> = []
  for (let size = 2; size <= Math.min(Math.max(maxSize, 2), 5); size += 1) {
    const comparison = groupComparison(tiers, Array(size).fill(penalties))
    if (!comparison || comparison.savings <= 0) continue
    result.push({
      size,
      combined: comparison.combined,
      individualTotal: comparison.individualTotal,
      groupCost: comparison.groupCost,
      savings: comparison.savings,
      perPerson: comparison.groupCost / size,
    })
  }
  return result
}
