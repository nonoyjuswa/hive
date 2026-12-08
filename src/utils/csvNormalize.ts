import type {
  ClearanceCategory,
  ItemType,
  ItemStatus,
  PenaltyImportRow,
} from '../types/database'
import { parseStatusAlias } from './itemStatus'

export interface CsvError {
  row: number
  message: string
}

export interface StudentCsvRow {
  row: number
  student_number: string
  last_name: string
  first_name: string
  student_type: 'regular' | 'irregular'
}

export interface ItemCsvRow {
  row: number
  student_number: string
  category: ClearanceCategory
  organization: string
  item_type: ItemType
  title: string
  description: string
  amount: number
  is_settled: boolean
  status: ItemStatus
  note: string
  receipt_ref: string
  paid_on: string
}

export function normalizeCategory(value: unknown): ClearanceCategory | null {
  const key = String(value ?? '').trim().toLowerCase()
  if (['student_council', 'student council', 'sc', 'council'].includes(key)) {
    return 'student_council'
  }
  if (['minor_org', 'minor org', 'org', 'organization'].includes(key)) {
    return 'minor_org'
  }
  if (['class', 'class funds', 'whole class'].includes(key)) return 'class'
  return null
}

export function normalizeItemType(value: unknown): ItemType | null {
  const key = String(value ?? '').trim().toLowerCase()
  if (['fee', 'fees', 'lacking', 'lacking payment'].includes(key)) return 'fee'
  if (['penalty', 'fine', 'penalties'].includes(key)) return 'penalty'
  if (['requirement', 'checklist', 'document', 'task'].includes(key)) return 'requirement'
  return null
}

export function parseAmount(value: unknown): number | null {
  if (value === null || value === undefined) return 0
  const text = String(value).trim()
  if (!text) return 0
  const cleaned = text
    .replace(/₱/g, '')
    .replace(/php/gi, '')
    .replace(/,/g, '')
    .replace(/\s/g, '')
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return null
  const amount = Number(cleaned)
  if (!Number.isFinite(amount) || amount < 0) return null
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

export function parseBoolean(value: unknown): boolean | null {
  if (value === null || value === undefined) return false
  const key = String(value).trim().toLowerCase()
  if (!key) return false
  if (['yes', 'y', 'true', '1', 'paid', 'done', 'complete', 'completed', 'settled', '✓'].includes(key)) return true
  if (['no', 'n', 'false', '0', 'unpaid', 'missing', 'pending', 'incomplete', 'empty'].includes(key)) return false
  return null
}

export function buildStudentRows(
  rows: Array<Record<string, string>>,
  lineNumbers: number[],
): { payload: StudentCsvRow[]; errors: CsvError[] } {
  const payload: StudentCsvRow[] = []
  const errors: CsvError[] = []
  rows.forEach((row, index) => {
    const rowNumber = lineNumbers[index] ?? index + 2
    const studentNumber = String(row.student_number ?? '').trim()
    let lastName = String(row.last_name ?? '').trim()
    let firstName = String(row.first_name ?? '').trim()
    const fullName = String(row.full_name ?? '').trim()
    if ((!lastName || !firstName) && fullName.includes(',')) {
      const comma = fullName.indexOf(',')
      lastName = lastName || fullName.slice(0, comma).trim()
      firstName = firstName || fullName.slice(comma + 1).trim()
    }
    const studentType = String(row.student_type ?? 'regular').trim().toLowerCase()
    const normalizedType = studentType === 'irregular' ? 'irregular' : 'regular'
    if (!studentNumber) errors.push({ row: rowNumber, message: 'Student number is required' })
    if (!lastName) errors.push({ row: rowNumber, message: 'Last name is required' })
    if (!firstName) errors.push({ row: rowNumber, message: 'First name is required' })
    if (studentNumber.length > 40) errors.push({ row: rowNumber, message: 'Student number must be 40 characters or fewer' })
    if (lastName.length > 80) errors.push({ row: rowNumber, message: 'Last name must be 80 characters or fewer' })
    if (firstName.length > 80) errors.push({ row: rowNumber, message: 'First name must be 80 characters or fewer' })
    if (studentType && studentType !== 'regular' && studentType !== 'irregular') {
      errors.push({ row: rowNumber, message: 'Student type must be regular or irregular' })
    }
    payload.push({
      row: rowNumber,
      student_number: studentNumber,
      last_name: lastName,
      first_name: firstName,
      student_type: normalizedType,
    })
  })
  return { payload, errors }
}

export function buildItemRows(
  rows: Array<Record<string, string>>,
  lineNumbers: number[],
): { payload: ItemCsvRow[]; errors: CsvError[] } {
  const payload: ItemCsvRow[] = []
  const errors: CsvError[] = []
  rows.forEach((row, index) => {
    const rowNumber = lineNumbers[index] ?? index + 2
    const category = normalizeCategory(row.category)
    const itemType = normalizeItemType(row.item_type)
    const amount = parseAmount(row.amount)
    const settled = parseBoolean(row.is_settled)
    const importedStatus = parseStatusAlias(row.status)
    const status = importedStatus ?? (settled ? 'complete' : 'lacking')
    const note = String(row.note ?? '').trim()
    const receiptRef = String(row.receipt_ref ?? '').trim()
    const paidOn = String(row.paid_on ?? '').trim()
    const title = String(row.title ?? '').trim()
    const organization = String(row.organization ?? '').trim()
    const studentNumber = String(row.student_number ?? '').trim()

    if (!category) errors.push({ row: rowNumber, message: 'Unknown category' })
    if (!itemType) errors.push({ row: rowNumber, message: 'Unknown item type' })
    if (amount === null) errors.push({ row: rowNumber, message: 'Invalid amount' })
    if (settled === null) errors.push({ row: rowNumber, message: 'Invalid is_settled boolean' })
    if (String(row.status ?? '').trim() && importedStatus === null) {
      errors.push({ row: rowNumber, message: 'Invalid status' })
    }
    if (status === 'exempt' && !note) {
      errors.push({ row: rowNumber, message: 'Exempt items require a note' })
    }
    if (note.length > 300) {
      errors.push({ row: rowNumber, message: 'Note must be 300 characters or fewer' })
    }
    if (!title) errors.push({ row: rowNumber, message: 'Title is required' })
    if (title.length > 200) errors.push({ row: rowNumber, message: 'Title must be 200 characters or fewer' })
    if (!studentNumber) errors.push({ row: rowNumber, message: 'Student number is required' })
    if (category === 'minor_org' && !organization) {
      errors.push({ row: rowNumber, message: 'Organization is required for minor_org' })
    }
    if (category !== null && category !== 'minor_org' && organization) {
      errors.push({ row: rowNumber, message: 'Organization must be empty unless category is minor_org' })
    }
    if (itemType === 'requirement' && amount !== null && amount !== 0) {
      errors.push({ row: rowNumber, message: 'Requirements must have amount 0' })
    }

    payload.push({
      row: rowNumber,
      student_number: studentNumber,
      category: category ?? ('class' as ClearanceCategory),
      organization,
      item_type: itemType ?? ('requirement' as ItemType),
      title,
      description: String(row.description ?? '').trim(),
      amount: amount ?? 0,
      is_settled: settled ?? false,
      status,
      note,
      receipt_ref: receiptRef,
      paid_on: paidOn,
    })
  })
  return { payload, errors }
}

export function buildPenaltyRows(
  rows: Array<Record<string, string>>,
  lineNumbers: number[],
): { payload: PenaltyImportRow[]; errors: CsvError[] } {
  const payload: PenaltyImportRow[] = []
  const errors: CsvError[] = []
  rows.forEach((row, index) => {
    const rowNumber = lineNumbers[index] ?? index + 2
    const lastName = String(row.last_name ?? '').trim()
    const firstName = String(row.first_name ?? '').trim()
    const absences = Number.parseInt(String(row.absences ?? ''), 10)
    const uWeek = Number.parseInt(String(row.u_week ?? ''), 10)
    const generalAssembly = Number.parseInt(String(row.general_assembly ?? ''), 10)
    const altTab = Number.parseInt(String(row.alt_tab ?? ''), 10)
    const votingDone = parseBoolean(row.voting_done)
    const prepDone = parseBoolean(row.designs_prep_done)
    const setupDone = parseBoolean(row.designs_setup_done)

    if (!lastName) errors.push({ row: rowNumber, message: 'Last name is required' })
    if (!firstName) errors.push({ row: rowNumber, message: 'First name is required' })
    if (![absences, uWeek, generalAssembly, altTab].every(Number.isInteger)) {
      errors.push({ row: rowNumber, message: 'Absence counts must be whole numbers' })
    }
    if ([absences, uWeek, generalAssembly, altTab].some((value) => value < 0)) {
      errors.push({ row: rowNumber, message: 'Negative numbers are not allowed' })
    }
    if (Number.isInteger(absences) && Number.isInteger(uWeek) && Number.isInteger(generalAssembly) && Number.isInteger(altTab)
      && absences !== uWeek + generalAssembly + altTab) {
      errors.push({ row: rowNumber, message: 'Absences must equal U-Week plus General Assembly plus Alt+Tab' })
    }
    if ([votingDone, prepDone, setupDone].includes(null)) {
      errors.push({ row: rowNumber, message: 'Penalty task fields must use yes/no, true/false, or 1/0' })
    }

    payload.push({
      row: rowNumber,
      last_name: lastName,
      first_name: firstName,
      absences: Number.isFinite(absences) ? absences : 0,
      u_week: Number.isFinite(uWeek) ? uWeek : 0,
      general_assembly: Number.isFinite(generalAssembly) ? generalAssembly : 0,
      alt_tab: Number.isFinite(altTab) ? altTab : 0,
      voting_done: votingDone ?? false,
      designs_prep_done: prepDone ?? false,
      designs_setup_done: setupDone ?? false,
    })
  })
  return { payload, errors }
}
