import { describe, expect, it } from 'vitest'
import type { PenaltyTier } from '../types/database'
import { findTier, groupComparison, groupGuide, tierCost } from './penalty'

const tiers: PenaltyTier[] = [
  { id: 'i1', option: 'individual', min_penalties: 1, max_penalties: 1, items: [{ sort: 1, item_name: 'Set', qty: 1, unit_price: 125, detail: null }] },
  { id: 'i2', option: 'individual', min_penalties: 2, max_penalties: 2, items: [{ sort: 1, item_name: 'Set', qty: 1, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 50, detail: null }] },
  { id: 'i3', option: 'individual', min_penalties: 3, max_penalties: 3, items: [{ sort: 1, item_name: 'Set', qty: 1, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 100, detail: null }] },
  { id: 'i6', option: 'individual', min_penalties: 4, max_penalties: 6, items: [{ sort: 1, item_name: 'Set', qty: 2, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 25, detail: null }] },
  { id: 'i7', option: 'individual', min_penalties: 7, max_penalties: 9, items: [{ sort: 1, item_name: 'Set', qty: 2, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 75, detail: null }] },
  { id: 'i13', option: 'individual', min_penalties: 13, max_penalties: null, items: [{ sort: 1, item_name: 'Set', qty: 3, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 50, detail: null }] },
  { id: 'g3', option: 'group', min_penalties: 3, max_penalties: 3, items: [{ sort: 1, item_name: 'Set', qty: 1, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 50, detail: null }] },
  { id: 'g4', option: 'group', min_penalties: 4, max_penalties: 6, items: [{ sort: 1, item_name: 'Set', qty: 1, unit_price: 125, detail: null }, { sort: 2, item_name: 'Other', qty: 1, unit_price: 100, detail: null }] },
]

describe('CSS penalty tiers', () => {
  it('finds required individual costs', () => {
    expect(tierCost(findTier(tiers, 'individual', 0))).toBe(0)
    expect(tierCost(findTier(tiers, 'individual', 1))).toBe(125)
    expect(tierCost(findTier(tiers, 'individual', 2))).toBe(175)
    expect(tierCost(findTier(tiers, 'individual', 6))).toBe(275)
    expect(tierCost(findTier(tiers, 'individual', 7))).toBe(325)
    expect(tierCost(findTier(tiers, 'individual', 13))).toBe(425)
    expect(tierCost(findTier(tiers, 'individual', 40))).toBe(425)
  })
  it('compares two-member and three-member groups', () => {
    expect(groupComparison(tiers, [2, 2])).toMatchObject({ individualTotal: 350, groupCost: 225, savings: 125 })
    expect(groupComparison(tiers, [1, 1, 1])).toMatchObject({ individualTotal: 375, groupCost: 175, savings: 200 })
  })
  it('rejects unavailable group comparisons', () => {
    expect(groupComparison(tiers, [1, 1])).toBeNull()
    expect(groupComparison(tiers, [1, 1, 1, 1, 1, 1])).toBeNull()
    expect(groupComparison(tiers, [7, 0, 0, 0, 0])).toBeNull()
  })
  it('builds an automatic group savings guide', () => {
    expect(groupGuide(tiers, 1)).toEqual([])
    expect(groupGuide(tiers, 2)).toContainEqual(expect.objectContaining({
      size: 2,
      combined: 4,
      individualTotal: 350,
      groupCost: 225,
      savings: 125,
      perPerson: 112.5,
    }))
    expect(groupGuide(tiers, 10)).toEqual([])
  })
})
