import type { PenaltyColumn, PenaltyImportRow } from '../types/database'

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
  columnMap: Record<string, number | null>
}

export interface DetectedPenaltyColumn {
  header: string
  index: number
  column: PenaltyColumn
}

export interface UnknownPenaltyColumn {
  header: string
  index: number
  suggestedKey: string
  suggestedKind: PenaltyColumn['kind']
}

export interface ResolvedUnknownColumn {
  index: number
  key: string
  kind: PenaltyColumn['kind']
  label?: string
}

const LAST_NAME_HEADERS = new Set([
  'last_name', 'lastname', 'last', 'surname', 'family_name', 'familyname', 'lname',
])
const FIRST_NAME_HEADERS = new Set([
  'first_name', 'firstname', 'first', 'given_name', 'givenname', 'forename', 'fname',
])
const NAME_HEADERS = new Set([
  ...LAST_NAME_HEADERS,
  ...FIRST_NAME_HEADERS,
  'name', 'full_name', 'fullname', 'student_name', 'studentname',
])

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

export function slugifyColumnKey(header: string): string {
  const slug = header.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  const prefixed = /^\d/.test(slug) ? `c_${slug}` : slug
  return prefixed.slice(0, 40).replace(/_+$/g, '')
}

export function penaltyTemplateHeaders(columns: PenaltyColumn[]): string[] {
  const active = [...columns]
    .filter((column) => column.is_active)
    .sort((a, b) => a.sort - b.sort || a.key.localeCompare(b.key))
  return [
    'last_name',
    'first_name',
    ...active.filter((column) => column.kind === 'attendance').map((column) => column.key),
    ...active.filter((column) => column.kind === 'offset').map((column) => `offset_${column.key}`),
  ]
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
}

export function detectColumns(
  headers: string[],
  columns: PenaltyColumn[],
): {
  matched: DetectedPenaltyColumn[]
  unknown: UnknownPenaltyColumn[]
  missingActive: PenaltyColumn[]
} {
  const matched: DetectedPenaltyColumn[] = []
  const unknown: UnknownPenaltyColumn[] = []
  const matchedKeys = new Set<string>()

  headers.forEach((header, index) => {
    const normalized = normalizeHeader(header)
    if (!normalized || NAME_HEADERS.has(normalized)) return

    const lowerHeader = header.trim().toLowerCase()
    const column = columns.find((candidate) =>
      candidate.key.toLowerCase() === lowerHeader
      || (candidate.kind === 'offset' && `offset_${candidate.key}`.toLowerCase() === lowerHeader)
      || candidate.label.trim().toLowerCase() === lowerHeader,
    )
    if (column) {
      matched.push({ header, index, column })
      matchedKeys.add(column.key)
      return
    }

    const suggestedKind: PenaltyColumn['kind'] =
      lowerHeader.startsWith('offset_') || /vot|design|offset/.test(lowerHeader)
        ? 'offset'
        : 'attendance'
    const slug = slugifyColumnKey(header)
    const suggestedKey = slug.startsWith('offset_') ? slug.slice('offset_'.length) : slug
    unknown.push({ header, index, suggestedKey, suggestedKind })
  })

  return {
    matched,
    unknown,
    missingActive: columns.filter((column) => column.is_active && !matchedKeys.has(column.key)),
  }
}

function findNameHeader(headers: string[], name: 'last' | 'first'): string | undefined {
  const aliases = name === 'last' ? LAST_NAME_HEADERS : FIRST_NAME_HEADERS
  return headers.find((header) => aliases.has(normalizeHeader(header)))
}

function buildRow(
  rowNumber: number,
  lastName: unknown,
  firstName: unknown,
  mappedColumns: Array<{ header: string; key: string; kind: PenaltyColumn['kind']; label: string }>,
  valueAt: (header: string) => unknown,
  errors: PenaltyImportError[],
): PenaltyImportRow {
  const normalizedLastName = String(lastName ?? '').trim()
  const normalizedFirstName = String(firstName ?? '').trim()
  if (!normalizedLastName) errors.push({ row: rowNumber, message: 'Last name is required.' })
  if (!normalizedFirstName) errors.push({ row: rowNumber, message: 'First name is required.' })

  const cells: Record<string, number | boolean> = {}
  for (const column of mappedColumns) {
    const value = valueAt(column.header)
    if (column.kind === 'attendance') {
      try {
        cells[column.key] = parseAttendanceCell(value)
      } catch {
        errors.push({ row: rowNumber, message: `${column.label} must be blank, 0, or 1.` })
        cells[column.key] = 0
      }
    } else {
      cells[column.key] = parseOffsetCell(value)
    }
  }

  return {
    row: rowNumber,
    last_name: normalizedLastName,
    first_name: normalizedFirstName,
    cells,
  }
}

export function buildRowsFromTemplate(
  rows: Array<Record<string, string>>,
  headers: string[],
  columns: PenaltyColumn[],
  resolvedUnknown: ResolvedUnknownColumn[] = [],
): PenaltyRowBuildResult {
  const detection = detectColumns(headers, columns)
  const mappedColumns = new Map<number, { header: string; key: string; kind: PenaltyColumn['kind']; label: string }>()
  for (const match of detection.matched) {
    mappedColumns.set(match.index, {
      header: match.header,
      key: match.column.key,
      kind: match.column.kind,
      label: match.column.label,
    })
  }
  for (const resolved of resolvedUnknown) {
    const header = headers[resolved.index]
    if (header !== undefined) {
      mappedColumns.set(resolved.index, {
        header,
        key: resolved.key,
        kind: resolved.kind,
        label: resolved.label ?? header,
      })
    }
  }

  const lastNameHeader = findNameHeader(headers, 'last')
  const firstNameHeader = findNameHeader(headers, 'first')
  const payload: PenaltyImportRow[] = []
  const errors: PenaltyImportError[] = []

  rows.forEach((row, index) => {
    payload.push(buildRow(
      index + 2,
      lastNameHeader ? row[lastNameHeader] : '',
      firstNameHeader ? row[firstNameHeader] : '',
      [...mappedColumns.values()],
      (header) => row[header],
      errors,
    ))
  })

  return { payload, errors }
}

export function buildRowsFromRaw(
  rawRows: string[][],
  mapping: RawPenaltyMapping,
  columns: PenaltyColumn[],
): PenaltyRowBuildResult {
  const payload: PenaltyImportRow[] = []
  const errors: PenaltyImportError[] = []
  if (!Number.isInteger(mapping.firstDataRow) || mapping.firstDataRow < 1) {
    return { payload, errors: [{ row: 1, message: 'First data row must be 1 or greater.' }] }
  }

  const nameColumns = [mapping.lastNameColumn, mapping.firstNameColumn]
  if (nameColumns.some((column) => !Number.isInteger(column) || column < 0)) {
    return { payload, errors: [{ row: 1, message: 'Choose valid columns for the raw sheet mapping.' }] }
  }
  const columnsByKey = new Map(columns.map((column) => [column.key, column]))
  const mappedColumns: Array<{ header: string; index: number; column: PenaltyColumn }> = []
  for (const [key, index] of Object.entries(mapping.columnMap)) {
    if (index === null) continue
    const column = columnsByKey.get(key)
    if (!column || !Number.isInteger(index) || index < 0) {
      return { payload, errors: [{ row: 1, message: 'Choose valid columns for the raw sheet mapping.' }] }
    }
    mappedColumns.push({ header: key, index, column })
  }

  rawRows.slice(mapping.firstDataRow - 1).forEach((row, offset) => {
    const rowNumber = mapping.firstDataRow + offset
    if (row.every((value) => !String(value ?? '').trim())) return
    const lastName = row[mapping.lastNameColumn] ?? ''
    const firstName = row[mapping.firstNameColumn] ?? ''
    const cells: Record<string, number | boolean> = {}
    if (!String(lastName).trim()) errors.push({ row: rowNumber, message: 'Last name is required.' })
    if (!String(firstName).trim()) errors.push({ row: rowNumber, message: 'First name is required.' })

    for (const mapped of mappedColumns) {
      const value = row[mapped.index] ?? ''
      if (mapped.column.kind === 'attendance') {
        try {
          cells[mapped.column.key] = parseAttendanceCell(value)
        } catch {
          errors.push({
            row: rowNumber,
            message: `${mapped.column.label} must be blank, 0, or 1.`,
          })
          cells[mapped.column.key] = 0
        }
      } else {
        cells[mapped.column.key] = parseOffsetCell(value)
      }
    }
    payload.push({
      row: rowNumber,
      last_name: String(lastName).trim(),
      first_name: String(firstName).trim(),
      cells,
    })
  })

  if (payload.length === 0 && errors.length === 0) {
    errors.push({ row: mapping.firstDataRow, message: 'No student rows were found.' })
  }
  return { payload, errors }
}
