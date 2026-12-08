import { describe, expect, it } from 'vitest'
import { parseCsvFile } from './csvParse'

describe('CSV parsing', () => {
  it('strips BOM and normalizes aliases', async () => {
    const file = new File(['\uFEFFstudent_id,surname,firstname\n2026-001,Cruz,Juan'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.headers).toEqual(['student_number', 'last_name', 'first_name'])
  })
  it('preserves row numbers and quoted commas', async () => {
    const file = new File(['student_number,last_name,first_name\n2026-001,"Dela Cruz","Juan"'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.fileLineNumbers).toEqual([2])
    expect(result.rows[0].last_name).toBe('Dela Cruz')
  })
  it('ignores blank trailing lines', async () => {
    const file = new File(['student_number,last_name,first_name\n2026-001,Cruz,Juan\n\n'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.rows).toHaveLength(1)
  })
  it('reports no missing aliases for normalized headers', async () => {
    const file = new File(['id,surname,given_name\n2026-001,Cruz,Juan'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.missingHeaders).toEqual([])
  })
})
