export function escapeCsvCell(value: unknown, amountColumn = false): string {
  if (typeof value === 'number') return String(value)
  let text = String(value ?? '')
  if (!amountColumn && /^[=+\-@\t\r]/.test(text)) text = `'${text}`
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  const headerLine = headers.map((header) => escapeCsvCell(header)).join(',')
  const body = rows.map((row) => row.map((value) => escapeCsvCell(value)).join(',')).join('\r\n')
  return body ? `${headerLine}\r\n${body}` : headerLine
}

export function downloadCsv(filename: string, csvString: string): void {
  const blob = new Blob(['\uFEFF', csvString], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function timestampedName(prefix: string): string {
  const now = new Date()
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  return `${prefix}-${date}.csv`
}
