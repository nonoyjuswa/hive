import { describe, expect, it } from 'vitest'
import { normalizeName } from './names'

describe('normalizeName', () => {
  it('normalizes accents, periods, and spacing', () => {
    expect(normalizeName('  María  José ')).toBe('maria jose')
    expect(normalizeName('Dela.Cruz')).toBe('delacruz')
    expect(normalizeName('Ñuñez')).toBe('nunez')
  })
})
