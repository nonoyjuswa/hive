import { describe, expect, it } from 'vitest'
import { isBlocking, parseStatusAlias, statusLabel } from './itemStatus'

describe('item status', () => {
  it('labels statuses by item type', () => {
    expect(statusLabel('complete', 'requirement')).toBe('Done')
    expect(statusLabel('lacking', 'requirement')).toBe('Missing')
    expect(statusLabel('complete', 'fee')).toBe('Paid')
    expect(statusLabel('lacking', 'penalty')).toBe('Unpaid')
  })
  it('blocks only lacking and pending', () => {
    expect(isBlocking('lacking')).toBe(true)
    expect(isBlocking('pending')).toBe(true)
    expect(isBlocking('complete')).toBe(false)
    expect(isBlocking('exempt')).toBe(false)
  })
  it('parses CSV aliases', () => {
    expect(parseStatusAlias('paid')).toBe('complete')
    expect(parseStatusAlias('missing')).toBe('lacking')
    expect(parseStatusAlias('yellow')).toBe('pending')
    expect(parseStatusAlias('not received')).toBe('exempt')
  })
})
