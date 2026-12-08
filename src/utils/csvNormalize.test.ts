import { describe, expect, it } from 'vitest'
import { buildStudentRows, normalizeCategory, normalizeItemType, parseAmount, parseBoolean } from './csvNormalize'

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
    expect(normalizeItemType('other items')).toBe('other')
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
  it('builds split student names and accepts Last, First full_name', () => {
    const split = buildStudentRows([
      { student_number: '2026-001', last_name: 'Cruz', first_name: 'Juan', student_type: 'regular' },
    ], [2])
    expect(split.errors).toEqual([])
    expect(split.payload[0].last_name).toBe('Cruz')

    const combined = buildStudentRows([
      { student_number: '2026-002', full_name: 'Dela Cruz, Maria', student_type: 'irregular' },
    ], [3])
    expect(combined.errors).toEqual([])
    expect(combined.payload[0]).toMatchObject({
      last_name: 'Dela Cruz',
      first_name: 'Maria',
      student_type: 'irregular',
    })
  })
})
