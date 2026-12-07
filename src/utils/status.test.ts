import { describe, expect, it } from 'vitest'
import { calculateStudentStatus } from './status'

describe('calculateStudentStatus', () => {
  it('returns Cleared only with no unsettled items', () => {
    expect(calculateStudentStatus(0)).toBe('Cleared')
  })
  it('returns With Lackings when an item remains', () => {
    expect(calculateStudentStatus(1)).toBe('With Lackings')
  })
})
