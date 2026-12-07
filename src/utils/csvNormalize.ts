import type {
  ClearanceCategory,
  ItemType,
} from '../types/database'

export interface CsvError {
  row: number
  message: string
}

export interface StudentCsvRow {
  row: number
  student_number: string
  full_name: string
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
    const fullName = String(row.full_name ?? '').trim()
    if (!studentNumber) errors.push({ row: rowNumber, message: 'Student number is required' })
    if (!fullName) errors.push({ row: rowNumber, message: 'Full name is required' })
    if (studentNumber.length > 40) errors.push({ row: rowNumber, message: 'Student number must be 40 characters or fewer' })
    if (fullName.length > 150) errors.push({ row: rowNumber, message: 'Full name must be 150 characters or fewer' })
    payload.push({ row: rowNumber, student_number: studentNumber, full_name: fullName })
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
    const title = String(row.title ?? '').trim()
    const organization = String(row.organization ?? '').trim()
    const studentNumber = String(row.student_number ?? '').trim()

    if (!category) errors.push({ row: rowNumber, message: 'Unknown category' })
    if (!itemType) errors.push({ row: rowNumber, message: 'Unknown item type' })
    if (amount === null) errors.push({ row: rowNumber, message: 'Invalid amount' })
    if (settled === null) errors.push({ row: rowNumber, message: 'Invalid is_settled boolean' })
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
    })
  })
  return { payload, errors }
}
