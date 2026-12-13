import { describe, expect, it } from 'vitest'
import type { PenaltyColumn } from '../types/database'
import {
  buildRowsFromRaw,
  buildRowsFromTemplate,
  detectColumns,
  parseAttendanceCell,
  parseOffsetCell,
  penaltyTemplateHeaders,
  slugifyColumnKey,
} from './penaltyImport'

function column(
  key: string,
  label: string,
  kind: PenaltyColumn['kind'],
  sort: number,
  isActive = true,
): PenaltyColumn {
  return {
    id: key,
    key,
    label,
    kind,
    event_key: kind === 'attendance' ? 'attendance' : null,
    sort,
    is_active: isActive,
  }
}

describe('penalty import parsing', () => {
  it('accepts only blank, zero, and one attendance values', () => {
    expect(parseAttendanceCell('')).toBe(0)
    expect(parseAttendanceCell('0')).toBe(0)
    expect(parseAttendanceCell('1')).toBe(1)
    expect(() => parseAttendanceCell('2')).toThrow()
    expect(() => parseAttendanceCell('1.0')).toThrow()
  })

  it('treats offset negatives as not done and other text as done', () => {
    for (const value of ['not done', 'No', 'n/a', 'false', '0 days', '-not yet', 'undone', '']) {
      expect(parseOffsetCell(value)).toBe(false)
    }
    for (const value of ['done by trae', 'Done', 'yes']) {
      expect(parseOffsetCell(value)).toBe(true)
    }
  })

  it('slugifies headers and limits keys to 40 characters', () => {
    expect(slugifyColumnKey('S10 In')).toBe('s10_in')
    expect(slugifyColumnKey('10th Session')).toBe('c_10th_session')
    expect(slugifyColumnKey('A'.repeat(50))).toHaveLength(40)
  })

  it('builds ordered template headers from active columns', () => {
    const columns = [
      column('design_prep', 'Design prep', 'offset', 9),
      column('s2_in', 'Session 2 In', 'attendance', 2),
      column('voting', 'Voting', 'offset', 7),
      column('s1_in', 'Session 1 In', 'attendance', 1),
      column('unused', 'Unused', 'attendance', 3, false),
    ]
    expect(penaltyTemplateHeaders(columns)).toEqual([
      'last_name', 'first_name', 's1_in', 's2_in', 'offset_voting', 'offset_design_prep',
    ])
  })

  it('detects existing keys, offset headers, unknowns, and missing active columns', () => {
    const columns = [
      column('s1_in', 'Session 1 In', 'attendance', 1),
      column('s2_in', 'Session 2 In', 'attendance', 2),
      column('voting', 'Voting', 'offset', 101),
    ]
    const detected = detectColumns(
      ['last_name', 'first_name', 's1_in', 'offset_voting', 'S10 In'],
      columns,
    )
    expect(detected.matched.map((item) => item.column.key)).toEqual(['s1_in', 'voting'])
    expect(detected.unknown).toEqual([{
      header: 'S10 In',
      index: 4,
      suggestedKey: 's10_in',
      suggestedKind: 'attendance',
    }])
    expect(detected.missingActive.map((item) => item.key)).toEqual(['s2_in'])
  })

  it('builds template rows including resolved columns and labels cell errors', () => {
    const columns = [column('s1_in', 'Session 1 In', 'attendance', 1)]
    const headers = ['surname', 'given_name', 's1_in', 'S10 In']
    const result = buildRowsFromTemplate(
      [{
        surname: 'Dela Cruz',
        given_name: 'Juan',
        s1_in: '1',
        'S10 In': '0',
      }],
      headers,
      columns,
      [{ index: 3, key: 's10_in', kind: 'attendance', label: 'Session 10 In' }],
    )
    expect(result.errors).toEqual([])
    expect(result.payload[0]).toEqual({
      row: 2,
      last_name: 'Dela Cruz',
      first_name: 'Juan',
      cells: { s1_in: 1, s10_in: 0 },
    })

    const invalid = buildRowsFromTemplate(
      [{ surname: 'Santos', given_name: 'Maria', s1_in: 'present' }],
      headers,
      columns,
    )
    expect(invalid.errors).toContainEqual({
      row: 2,
      message: 'Session 1 In must be blank, 0, or 1.',
    })
  })

  it('builds raw rows from a per-column mapping', () => {
    const columns = [
      column('s1_in', 'Session 1 In', 'attendance', 1),
      column('voting', 'Voting', 'offset', 101),
    ]
    const result = buildRowsFromRaw(
      [['last', 'first', 'attendance', 'offset'], ['Santos', 'Maria', '1', 'Done']],
      {
        firstDataRow: 2,
        lastNameColumn: 0,
        firstNameColumn: 1,
        columnMap: { s1_in: 2, voting: 3 },
      },
      columns,
    )
    expect(result.errors).toEqual([])
    expect(result.payload).toEqual([{
      row: 2,
      last_name: 'Santos',
      first_name: 'Maria',
      cells: { s1_in: 1, voting: true },
    }])
  })
})
