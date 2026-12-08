import { describe, expect, it } from 'vitest'
import { amountRemaining, isPartiallyPaid } from './payments'

describe('payments', () => {
  it('handles unpaid, partial, full, negative, and string values', () => {
    expect(amountRemaining({ amount: 250, amount_paid: 0 })).toBe(250)
    expect(amountRemaining({ amount: 250, amount_paid: 100 })).toBe(150)
    expect(amountRemaining({ amount: 250, amount_paid: 250 })).toBe(0)
    expect(amountRemaining({ amount: 250, amount_paid: -20 })).toBe(250)
    expect(amountRemaining({ amount: '250', amount_paid: '100' })).toBe(150)
  })

  it('detects partial payment only for non-complete items', () => {
    expect(isPartiallyPaid({ amount: 250, amount_paid: 100, status: 'lacking' })).toBe(true)
    expect(isPartiallyPaid({ amount: 250, amount_paid: 250, status: 'lacking' })).toBe(false)
    expect(isPartiallyPaid({ amount: 250, amount_paid: 100, status: 'complete' })).toBe(false)
  })
})
