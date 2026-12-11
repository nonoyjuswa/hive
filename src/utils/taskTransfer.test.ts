import { describe, expect, it } from 'vitest'
import type { ClearanceStatus } from '../types/database'
import {
  buildTaskExportRows,
  buildTaskPayload,
  guessTaskMapping,
  taskExportFilename,
} from './taskTransfer'

const statuses = [
  { id: '1', key: 'lacking', name: 'Lacking' },
] as ClearanceStatus[]

describe('task transfer', () => {
  it('builds filtered exports with balances and filename', () => {
    const rows = buildTaskExportRows([
      { student_id: '1', student: { student_number: '001', last_name: 'Zulu', first_name: 'Ana' }, status: 'lacking', amount: 250, amount_paid: 100 },
      { student_id: '2', student: { student_number: '002', last_name: 'Able', first_name: 'Ben' }, status: 'complete', amount: 100, amount_paid: 100 },
    ], statuses, 'all')
    expect(rows[0][1]).toBe('Able')
    expect(rows[1][6]).toBe(150)
    expect(taskExportFilename('Pin / Shirt')).toContain('pin-shirt')
  })

  it('guesses messy headers without false positives', () => {
    expect(guessTaskMapping(['Student No.', 'Date Paid', 'Coordinator', 'Amt Paid', 'OR #'])).toMatchObject({
      student_number: 0,
      paid_on: 1,
      amount_paid: 3,
      receipt_ref: 4,
    })
    expect(guessTaskMapping(['Student No.', 'Coordinator'])).not.toHaveProperty('receipt_ref')
  })

  it('parses pesos, comma amounts, dates, and skips blanks', () => {
    const mapping = guessTaskMapping(['Student No.', 'Amount Paid', 'Date Paid'])
    mapping.student_number = 0
    mapping.amount_paid = 1
    mapping.paid_on = 2
    const result = buildTaskPayload([
      ['Student No.', 'Amount Paid', 'Date Paid'],
      ['001', '₱1,250.50', '12/8/2026'],
      ['', '', ''],
    ], mapping, { firstDataRow: 2, sumDuplicates: false })
    expect(result.errors).toEqual([])
    expect(result.payload).toEqual([
      { row: 2, student_number: '001', amount_paid: 1250.5, paid_on: '2026-12-08' },
    ])
  })

  it('sums duplicate payment rows', () => {
    const mapping = { student_number: 0, amount_paid: 1, receipt_ref: 2 } as const
    const result = buildTaskPayload([
      ['Student No.', 'Amount Paid', 'Receipt'],
      ['001', '100', 'A-1'],
      ['001', '50', 'A-2'],
    ], mapping, { firstDataRow: 2, sumDuplicates: true })
    expect(result.errors).toEqual([])
    expect(result.payload).toHaveLength(1)
    expect(result.payload[0]).toMatchObject({ student_number: '001', amount_paid: 150, receipt_ref: 'A-1, A-2' })
  })

  it('requires an identifier and reports missing date format', () => {
    const noId = buildTaskPayload([
      ['Status'],
      ['Lacking'],
    ], { status: 0 }, { firstDataRow: 2, sumDuplicates: false })
    expect(noId.errors.some((error) => error.message.includes('identifier'))).toBe(true)

    const onlyLast = buildTaskPayload([
      ['Last Name', 'Status'],
      ['Reyes', 'Lacking'],
    ], { last_name: 0, status: 1 }, { firstDataRow: 2, sumDuplicates: false })
    expect(onlyLast.errors.some((error) => error.message.includes('identifier'))).toBe(true)

    const badDate = buildTaskPayload([
      ['Student No.', 'Date Paid'],
      ['001', 'Dec 8'],
      ['001', '13/31/2026'],
    ], { student_number: 0, paid_on: 1 }, { firstDataRow: 2, sumDuplicates: false })
    expect(badDate.errors).toEqual([
      { row: 2, message: 'Use YYYY-MM-DD' },
      { row: 3, message: 'Use YYYY-MM-DD' },
    ])
  })
})
