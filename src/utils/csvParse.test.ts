import { describe, expect, it } from 'vitest'
import { parseCsvFile } from './csvParse'

describe('CSV parsing', () => {
  it('strips BOM and normalizes aliases', async () => {
    const file = new File(['\uFEFFstudent_id,student_name\n2026-001,Juan Cruz'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.headers).toEqual(['student_number', 'full_name'])
  })
  it('preserves row numbers and quoted commas', async () => {
    const file = new File(['student_number,full_name\n2026-001,"Dela Cruz, Juan"'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.fileLineNumbers).toEqual([2])
    expect(result.rows[0].full_name).toBe('Dela Cruz, Juan')
  })
  it('ignores blank trailing lines', async () => {
    const file = new File(['student_number,full_name\n2026-001,Juan\n\n'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.rows).toHaveLength(1)
  })
  it('reports no missing aliases for normalized headers', async () => {
    const file = new File(['id,name\n2026-001,Juan'], 'students.csv')
    const result = await parseCsvFile(file, 'students')
    expect(result.missingHeaders).toEqual([])
  })
})
