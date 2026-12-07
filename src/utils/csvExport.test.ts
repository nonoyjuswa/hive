import { describe, expect, it } from 'vitest'
import { escapeCsvCell, toCsv } from './csvExport'

describe('CSV export', () => {
  it('quotes commas, quotes, and line breaks', () => {
    expect(escapeCsvCell('Dela Cruz, Juan')).toBe('"Dela Cruz, Juan"')
    expect(escapeCsvCell('He said "hello"')).toBe('"He said ""hello"""')
    expect(escapeCsvCell('line1\nline2')).toBe('"line1\nline2"')
  })
  it('guards formula-like text', () => {
    expect(escapeCsvCell('=1+1')).toBe("'=1+1")
    expect(escapeCsvCell('+SUM(A1)')).toBe("'+SUM(A1)")
    expect(escapeCsvCell('-10')).toBe("'-10")
    expect(escapeCsvCell('@name')).toBe("'@name")
  })
  it('does not corrupt negative amount numbers', () => {
    expect(escapeCsvCell(-10, true)).toBe('-10')
  })
  it('uses CRLF', () => {
    expect(toCsv(['a', 'b'], [['1', '2']])).toBe('a,b\r\n1,2')
  })
})
