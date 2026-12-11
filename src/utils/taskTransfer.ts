import type { ClearanceStatus, TaskImportRow } from '../types/database'
import { timestampedName, toCsv } from './csvExport'
import { parseAmount } from './csvNormalize'
import { amountRemaining } from './payments'

export const TASK_EXPORT_HEADERS = [
  'student_number',
  'last_name',
  'first_name',
  'status',
  'amount_due',
  'amount_paid',
  'balance',
  'receipt_ref',
  'paid_on',
  'note',
] as const

export type TaskTransferMapping = Partial<Record<
  'student_number' | 'full_name' | 'last_name' | 'first_name' | 'status' | 'amount_paid' | 'receipt_ref' | 'paid_on' | 'note',
  number
>>

interface ExportAssignment {
  student_id: string
  student: { last_name: string; first_name: string; student_number: string }
  status: string
  amount: number | string
  amount_paid?: number | string | null
  receipt_ref?: string | null
  paid_on?: string | null
  note?: string | null
}

export function buildTaskExportRows(
  assignments: ExportAssignment[],
  statuses: ClearanceStatus[],
  filter: 'all' | 'settled' | 'unsettled',
) {
  const statusNames = new Map(statuses.map((status) => [status.key, status.name]))
  return assignments
    .filter((assignment) => {
      if (filter === 'settled') return assignment.status !== 'lacking'
      if (filter === 'unsettled') return assignment.status === 'lacking'
      return true
    })
    .sort((a, b) => (a.student.last_name ?? '').localeCompare(b.student.last_name ?? ''))
    .map((assignment) => [
      assignment.student.student_number,
      assignment.student.last_name,
      assignment.student.first_name,
      statusNames.get(assignment.status) ?? assignment.status,
      Number(assignment.amount ?? 0),
      Number(assignment.amount_paid ?? 0),
      amountRemaining(assignment),
      assignment.receipt_ref ?? '',
      assignment.paid_on ?? '',
      assignment.note ?? '',
    ])
}

export function taskExportFilename(title: string) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '') || 'task'
  return timestampedName(slug)
}

export function guessTaskMapping(headerRow: string[]): TaskTransferMapping {
  const mapping: TaskTransferMapping = {}
  headerRow.forEach((rawHeader, index) => {
    const header = rawHeader.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
    if (mapping.student_number === undefined && /^(student (no|number|id)|studentno|id)$/i.test(header)) mapping.student_number = index
    else if (mapping.full_name === undefined && /^(full name|name|student name)$/i.test(header)) mapping.full_name = index
    else if (mapping.last_name === undefined && /^(last name|surname|family name)$/i.test(header)) mapping.last_name = index
    else if (mapping.first_name === undefined && /^(first name|given name)$/i.test(header)) mapping.first_name = index
    else if (mapping.paid_on === undefined && /\b(date paid|payment date|paid on|date)\b/i.test(header)) mapping.paid_on = index
    else if (mapping.amount_paid === undefined && /\b(amt paid|amount paid|paid|payment)\b/i.test(header)) mapping.amount_paid = index
    else if (mapping.status === undefined && /^status$|^state$/.test(header)) mapping.status = index
    else if (mapping.receipt_ref === undefined && (/\b(receipt|or|or no|or number|reference)\b/i.test(header) || /\bor\s*#/i.test(rawHeader))) mapping.receipt_ref = index
    else if (mapping.note === undefined && /\b(note|notes|remarks|remark)\b/i.test(header)) mapping.note = index
  })
  return mapping
}

function normalizeIdentity(row: Record<string, string>, mapping: TaskTransferMapping) {
  const number = mapping.student_number !== undefined ? String(row[String(mapping.student_number)] ?? '').trim() : ''
  if (number) return `number:${number.toLowerCase()}`
  const last = mapping.last_name !== undefined ? String(row[String(mapping.last_name)] ?? '').trim().toLowerCase() : ''
  const first = mapping.first_name !== undefined ? String(row[String(mapping.first_name)] ?? '').trim().toLowerCase() : ''
  const full = mapping.full_name !== undefined ? String(row[String(mapping.full_name)] ?? '').trim().toLowerCase().replace(/,/g, '') : ''
  return last || first ? `names:${last}|${first}` : full ? `full:${full}` : ''
}

export function buildTaskPayload(
  rawRows: string[][],
  mapping: TaskTransferMapping,
  options: { firstDataRow: number; sumDuplicates: boolean },
) {
  const payload: TaskImportRow[] = []
  const errors: Array<{ row: number; message: string }> = []
  const hasIdentifier =
    mapping.student_number !== undefined ||
    mapping.full_name !== undefined ||
    (mapping.last_name !== undefined && mapping.first_name !== undefined)
  if (!hasIdentifier) errors.push({ row: options.firstDataRow, message: 'Map at least one student identifier column.' })
  const dataColumns = ['amount_paid', 'status', 'receipt_ref', 'paid_on', 'note']
    .every((field) => mapping[field as keyof TaskTransferMapping] === undefined)
  if (dataColumns) errors.push({ row: options.firstDataRow, message: 'Map at least one update column.' })

  const startIndex = Math.max(options.firstDataRow - 1, 0)
  const groups = new Map<string, { row: number; values: TaskImportRow }>()
  rawRows.slice(startIndex).forEach((cells, offset) => {
    if (!cells.some((cell) => String(cell ?? '').trim())) return
    const rowNumber = options.firstDataRow + offset
    const mapped: Record<string, string> = {}
    Object.entries(mapping).forEach(([, index]) => {
      if (index !== undefined) mapped[String(index)] = String(cells[index] ?? '').trim()
    })
    const row: TaskImportRow = { row: rowNumber }
    if (mapping.student_number !== undefined) row.student_number = mapped[String(mapping.student_number)] || undefined
    if (mapping.full_name !== undefined) row.full_name = mapped[String(mapping.full_name)] || undefined
    if (mapping.last_name !== undefined) row.last_name = mapped[String(mapping.last_name)] || undefined
    if (mapping.first_name !== undefined) row.first_name = mapped[String(mapping.first_name)] || undefined
    if (mapping.status !== undefined) row.status = mapped[String(mapping.status)] || undefined
    if (mapping.receipt_ref !== undefined) row.receipt_ref = mapped[String(mapping.receipt_ref)] || undefined
    if (mapping.note !== undefined) row.note = mapped[String(mapping.note)] || undefined
    if (mapping.paid_on !== undefined) {
      const rawDate = mapped[String(mapping.paid_on)] || ''
      if (rawDate) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) row.paid_on = rawDate
        else {
          const match = rawDate.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
          if (!match) errors.push({ row: rowNumber, message: 'Use YYYY-MM-DD' })
          else {
            const month = Number(match[1])
            const day = Number(match[2])
            const year = Number(match[3])
            const parsed = new Date(Date.UTC(year, month - 1, day))
            if (
              month < 1 || month > 12 ||
              day < 1 || day > 31 ||
              parsed.getUTCFullYear() !== year ||
              parsed.getUTCMonth() !== month - 1 ||
              parsed.getUTCDate() !== day
            ) {
              errors.push({ row: rowNumber, message: 'Use YYYY-MM-DD' })
            } else {
              row.paid_on = `${match[3]}-${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`
            }
          }
        }
      }
    }
    if (mapping.amount_paid !== undefined) {
      const rawAmount = mapped[String(mapping.amount_paid)] || ''
      if (rawAmount) {
        const amount = parseAmount(rawAmount)
        if (amount === null) errors.push({ row: rowNumber, message: 'Invalid amount' })
        else row.amount_paid = amount
      }
    }

    if (options.sumDuplicates) {
      const identity = normalizeIdentity(mapped, mapping)
      if (!identity) {
        payload.push(row)
        return
      }
      const existing = groups.get(identity)
      if (!existing) {
        groups.set(identity, { row: rowNumber, values: row })
      } else {
        if (row.amount_paid !== undefined) {
          existing.values.amount_paid = (existing.values.amount_paid ?? 0) + row.amount_paid
        }
        if (row.receipt_ref) {
          const refs = [existing.values.receipt_ref, row.receipt_ref].filter(Boolean).join(', ')
          existing.values.receipt_ref = [...new Set(refs.split(', ').map((value) => value.trim()).filter(Boolean))].join(', ')
        }
        if (row.paid_on) existing.values.paid_on = row.paid_on
        if (row.status) existing.values.status = row.status
        if (row.note) existing.values.note = row.note
      }
    } else {
      payload.push(row)
    }
  })
  if (options.sumDuplicates) payload.push(...[...groups.values()].map((group) => group.values))
  return { payload, errors }
}

export function taskExportCsv(assignments: ExportAssignment[], statuses: ClearanceStatus[], filter: 'all' | 'settled' | 'unsettled') {
  return toCsv(TASK_EXPORT_HEADERS as unknown as string[], buildTaskExportRows(assignments, statuses, filter))
}
