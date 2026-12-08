import { describe, expect, it } from 'vitest'
import { statusBlocksClearance, statusNeedsFollowUp, statusPalette } from './statusPalette'

describe('status palette', () => {
  it('maps every fixed color to static classes and an icon', () => {
    for (const color of ['green', 'red', 'yellow', 'blue', 'orange', 'gray', 'purple', 'pink']) {
      const palette = statusPalette(color)
      expect(palette.classes).toContain('border-')
      expect(['function', 'object']).toContain(typeof palette.Icon)
    }
    expect(statusPalette('unknown')).toEqual(statusPalette('gray'))
  })

  it('exposes blocking and follow-up semantics from status metadata', () => {
    expect(statusBlocksClearance({ blocks_clearance: true })).toBe(true)
    expect(statusBlocksClearance({ blocks_clearance: false })).toBe(false)
    expect(statusNeedsFollowUp({ needs_follow_up: true })).toBe(true)
  })
})
