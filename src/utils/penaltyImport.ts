import type { PenaltyImportRow } from '../types/database'

export const PENALTY_TEMPLATE_HEADERS = [
  'last_name',
  'first_name',
  's1_in',
  's1_out',
  's2_in',
  's2_out',
  's3_in',
  's3_out',
  's4_in',
  's4_out',
  's5_in',
  's5_out',
  's6_in',
  's6_out',
  's7_in',
  's7_out',
  's8_in',
  's8_out',
  's9_in',
  's9_out',
  'offset_voting',
  'offset_designs_prep',
  'offset_designs_setup',
] as const

export interface PenaltyImportError {
  row: number
  message: string
}

export interface PenaltyRowBuildResult {
  payload: PenaltyImportRow[]
  errors: PenaltyImportError[]
}

export interface RawPenaltyMapping {
  firstDataRow: number
  lastNameColumn: number
  firstNameColumn: number
  firstAttendanceColumn: number
  offsetVotingColumn: number | null
  offsetDesignsPrepColumn: number | null
  offsetDesignsSetupColumn: number | null
}

export function parseAttendanceCell(value: unknown): 0 | 1 {
  const cell = String(value ?? '').trim()
  if (cell === '' || cell === '0') return 0
  if (cell === '1') return 1
  throw new Error('Attendance must be blank, 0, or 1.')
}

export function parseOffsetCell(value: unknown): boolean {
  const cell = String(value ?? '').trim().toLowerCase()
  if (!cell) return false
  if (
    cell.startsWith('not') ||
    cell.startsWith('no') ||
    cell.startsWith('n/a') ||
    cell.startsWith('false') ||
    cell.startsWith('0') ||
    cell.startsWith('-') ||
    cell.startsWith('undone')
  ) {
    return false
  }
  return true
}

function buildRow(
  rowNumber: number,
  lastName: unknown,
  firstName: unknown,
  sessions: unknown[],
  offsets: [unknown, unknown, unknown],
  errors: PenaltyImportError[],
): PenaltyImportRow {
  const normalizedLastName = String(lastName ?? '').trim()
  const normalizedFirstName = String(firstName ?? '').trim()
  if (!normalizedLastName) errors.push({ row: rowNumber, message: 'Last name is required.' })
  if (!normalizedFirstName) errors.push({ row: rowNumber, message: 'First name is required.' })

  const parsedSessions = sessions.map((value, index) => {
    try {
      return parseAttendanceCell(value)
    } catch {
      errors.push({
        row: rowNumber,
        message: `${PENALTY_TEMPLATE_HEADERS[index + 2]} must be blank, 0, or 1.`,
      })
      return 0
    }
  })

  return {
    row: rowNumber,
    last_name: normalizedLastName,
    first_name: normalizedFirstName,
    sessions: parsedSessions,
    offset_voting: parseOffsetCell(offsets[0]),
    offset_designs_prep: parseOffsetCell(offsets[1]),
    offset_designs_setup: parseOffsetCell(offsets[2]),
  }
}

export function buildRowsFromTemplate(
  rows: Array<Record<string, string>>,
): PenaltyRowBuildResult {
  const payload: PenaltyImportRow[] = []
  const errors: PenaltyImportError[] = []

  rows.forEach((row, index) => {
    payload.push(
      buildRow(
        index + 2,
        row.last_name,
        row.first_name,
        PENALTY_TEMPLATE_HEADERS.slice(2, 20).map((header) => row[header]),
        [
          row.offset_voting,
          row.offset_designs_prep,
          row.offset_designs_setup,
        ],
        errors,
      ),
    )
  })

  return { payload, errors }
}

export function buildRowsFromRaw(
  rawRows: string[][],
  mapping: RawPenaltyMapping,
): PenaltyRowBuildResult {
  const payload: PenaltyImportRow[] = []
  const errors: PenaltyImportError[] = []

  if (!Number.isInteger(mapping.firstDataRow) || mapping.firstDataRow < 1) {
    return { payload, errors: [{ row: 1, message: 'First data row must be 1 or greater.' }] }
  }
  const columns = [
    mapping.lastNameColumn,
    mapping.firstNameColumn,
    mapping.firstAttendanceColumn,
    mapping.offsetVotingColumn,
    mapping.offsetDesignsPrepColumn,
    mapping.offsetDesignsSetupColumn,
  ]
  if (columns.some((column) => column !== null && (!Number.isInteger(column) || column < 0))) {
    return { payload, errors: [{ row: 1, message: 'Choose valid columns for the raw sheet mapping.' }] }
  }

  rawRows.slice(mapping.firstDataRow - 1).forEach((row, index) => {
    const rowNumber = mapping.firstDataRow + index
    if (row.every((value) => !String(value ?? '').trim())) return
    if (row.length < mapping.firstAttendanceColumn + 18) {
      errors.push({ row: rowNumber, message: 'Row is missing one or more attendance cells.' })
    }
    const valueAt = (column: number | null): string => (
      column === null ? '' : row[column] ?? ''
    )
    payload.push(
      buildRow(
        rowNumber,
        valueAt(mapping.lastNameColumn),
        valueAt(mapping.firstNameColumn),
        Array.from({ length: 18 }, (_, cell) => row[mapping.firstAttendanceColumn + cell] ?? ''),
        [
          valueAt(mapping.offsetVotingColumn),
          valueAt(mapping.offsetDesignsPrepColumn),
          valueAt(mapping.offsetDesignsSetupColumn),
        ],
        errors,
      ),
    )
  })

  if (payload.length === 0 && errors.length === 0) {
    errors.push({ row: mapping.firstDataRow, message: 'No student rows were found.' })
  }

  return { payload, errors }
}
