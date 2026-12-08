import { describe, expect, it } from 'vitest'
import {
  buildRowsFromRaw,
  buildRowsFromTemplate,
  parseAttendanceCell,
  parseOffsetCell,
  PENALTY_TEMPLATE_HEADERS,
} from './penaltyImport'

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

  it('builds template rows with absent attendance defaulting to zero', () => {
    const row = {
      last_name: 'Dela Cruz',
      first_name: 'Juan',
      s1_in: '1',
      s1_out: '0',
      offset_voting: 'Done',
      offset_designs_prep: 'not done',
      offset_designs_setup: '',
    }
    const result = buildRowsFromTemplate([row])
    expect(result.errors).toEqual([])
    expect(result.payload[0]).toMatchObject({
      row: 2,
      last_name: 'Dela Cruz',
      first_name: 'Juan',
      sessions: [1, 0, ...Array.from({ length: 16 }, () => 0)],
      offset_voting: true,
      offset_designs_prep: false,
      offset_designs_setup: false,
    })
    expect(PENALTY_TEMPLATE_HEADERS).toHaveLength(23)
  })

  it('reports invalid template cells and supports raw-sheet mappings', () => {
    const invalid = buildRowsFromTemplate([{
      last_name: 'Santos',
      first_name: 'Maria',
      s1_in: 'present',
    }])
    expect(invalid.errors).toContainEqual({
      row: 2,
      message: 's1_in must be blank, 0, or 1.',
    })

    const rawRow = [
      'surname',
      'given name',
      ...Array.from({ length: 18 }, (_, index) => index === 3 ? '1' : ''),
      'yes',
      'no',
      '',
    ]
    const raw = buildRowsFromRaw(
      [['header'], rawRow],
      {
        firstDataRow: 2,
        lastNameColumn: 0,
        firstNameColumn: 1,
        firstAttendanceColumn: 2,
        offsetVotingColumn: 20,
        offsetDesignsPrepColumn: 21,
        offsetDesignsSetupColumn: 22,
      },
    )
    expect(raw.errors).toEqual([])
    expect(raw.payload[0]).toMatchObject({
      row: 2,
      sessions: [0, 0, 0, 1, ...Array.from({ length: 14 }, () => 0)],
      offset_voting: true,
      offset_designs_prep: false,
      offset_designs_setup: false,
    })
  })
})
