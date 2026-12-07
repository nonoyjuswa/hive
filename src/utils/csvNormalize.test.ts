import { describe, expect, it } from 'vitest'
import { normalizeCategory, normalizeItemType, parseAmount, parseBoolean } from './csvNormalize'

describe('CSV normalization', () => {
  it('normalizes category aliases', () => {
    expect(normalizeCategory('student council')).toBe('student_council')
    expect(normalizeCategory('SC')).toBe('student_council')
    expect(normalizeCategory('minor org')).toBe('minor_org')
    expect(normalizeCategory('organization')).toBe('minor_org')
    expect(normalizeCategory('whole class')).toBe('class')
  })
  it('normalizes item type aliases', () => {
    expect(normalizeItemType('lacking payment')).toBe('fee')
    expect(normalizeItemType('fine')).toBe('penalty')
    expect(normalizeItemType('document')).toBe('requirement')
  })
  it('parses peso amounts', () => {
    expect(parseAmount('₱1,250.50')).toBe(1250.5)
    expect(parseAmount('')).toBe(0)
    expect(parseAmount('-10')).toBeNull()
  })
  it('parses booleans', () => {
    expect(parseBoolean('paid')).toBe(true)
    expect(parseBoolean('unpaid')).toBe(false)
    expect(parseBoolean('')).toBe(false)
    expect(parseBoolean('maybe')).toBeNull()
  })
})
