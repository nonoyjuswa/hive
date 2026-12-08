import Papa from 'papaparse'

export type CsvImportType = 'students' | 'items' | 'penalties'

export interface ParsedCsv {
  rows: Array<Record<string, string>>
  headers: string[]
  fileLineNumbers: number[]
  missingHeaders: string[]
}

function normalizeHeader(header: string): string {
  let normalized = header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')

  const aliases: Record<string, string> = {
    student_id: 'student_number',
    student_no: 'student_number',
    id_number: 'student_number',
    id: 'student_number',
    name: 'full_name',
    student_name: 'full_name',
    org: 'organization',
    organization_name: 'organization',
    type: 'item_type',
    settled: 'is_settled',
    paid: 'is_settled',
    done: 'is_settled',
    surname: 'last_name',
    lastname: 'last_name',
    family_name: 'last_name',
    firstname: 'first_name',
    given_name: 'first_name',
    item: 'title',
    item_name: 'title',
  }
  return aliases[normalized] ?? normalized
}

export async function parseCsvFile(
  file: File,
  importType?: CsvImportType,
): Promise<ParsedCsv> {
  if (file.size > 2 * 1024 * 1024) {
    throw new Error('CSV file is larger than 2 MB.')
  }

  let text = await file.text()
  text = text.replace(/^\uFEFF/, '')
  if (!text.trim()) {
    throw new Error('The CSV file is empty.')
  }

  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: normalizeHeader,
  })
  if (parsed.errors.length > 0) {
    const firstError = parsed.errors[0]
    throw new Error(`CSV parsing error${firstError.row !== undefined ? ` near row ${firstError.row + 1}` : ''}: ${firstError.message}`)
  }

  if (parsed.data.length > 2000) {
    throw new Error('CSV file contains more than 2000 data rows.')
  }

  const headers = (parsed.meta.fields ?? []).map(normalizeHeader)
  const required = importType === 'students'
    ? ['student_number']
    : importType === 'items'
      ? ['student_number', 'category', 'organization', 'item_type', 'title', 'description', 'amount', 'is_settled']
      : importType === 'penalties'
        ? ['last_name', 'first_name', 'absences', 'u_week', 'general_assembly', 'alt_tab']
        : ['student_number', 'category', 'organization', 'item_type', 'title', 'description', 'amount', 'is_settled']
  const missingHeaders = required.filter((header) =>
    !headers.includes(header),
  )
  if (importType === 'students') {
    const hasSplitNames = headers.includes('last_name') && headers.includes('first_name')
    const hasFullName = headers.includes('full_name')
    if (!hasSplitNames && !hasFullName) {
      missingHeaders.push('last_name and first_name (or full_name)')
    }
  }

  // Papa does not expose physical start-line data for every row. A simple
  // sequential line number is correct for normal Sheets exports and quoted
  // commas. Header line 1 means the first data row is line 2.
  const fileLineNumbers = parsed.data.map((_, index) => index + 2)

  return { rows: parsed.data, headers, fileLineNumbers, missingHeaders }
}
