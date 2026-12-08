import { describe, expect, it } from 'vitest'
import { CLEARANCE_LEVELS, levelLabel } from './levels'

describe('clearance levels', () => {
  it('uses the official hierarchy and labels', () => {
    expect(CLEARANCE_LEVELS).toEqual([
      { category: 'student_council', label: 'Student Council (CCISC)' },
      { category: 'minor_org', label: 'Organization (CSS)' },
      { category: 'class', label: 'Class (BSCS 4B)' },
    ])
    expect(levelLabel('minor_org')).toBe('Organization (CSS)')
  })
})
