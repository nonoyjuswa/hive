import { describe, expect, it } from 'vitest'
import { filterStudents } from './filterStudents'
import type { PublicStudentSummary } from '../types/database'

const students: PublicStudentSummary[] = [
  {
    student_id: '3',
    student_number: '2026-0003',
    full_name: 'Carlos Reyes',
    status: 'With Lackings',
    items_remaining: 2,
  },
  {
    student_id: '2',
    student_number: '2026-0002',
    full_name: 'maria Santos',
    status: 'Cleared',
    items_remaining: 0,
  },
  {
    student_id: '1',
    student_number: '2026-0001',
    full_name: 'Juan Dela Cruz',
    status: 'With Lackings',
    items_remaining: 1,
  },
]

describe('filterStudents', () => {
  it('matches a partial name', () => {
    expect(filterStudents(students, 'dela', 'all').map((item) => item.student_id))
      .toEqual(['1'])
    expect(filterStudents(students, '  JUAN   DELA  ', 'all').map((item) => item.student_id))
      .toEqual(['1'])
  })

  it('matches a student number', () => {
    expect(filterStudents(students, '0003', 'all').map((item) => item.student_id))
      .toEqual(['3'])
  })

  it('matches without case sensitivity', () => {
    expect(filterStudents(students, 'MARIA SANTOS', 'all').map((item) => item.student_id))
      .toEqual(['2'])
  })

  it('filters by status', () => {
    expect(filterStudents(students, '', 'Cleared').map((item) => item.student_id))
      .toEqual(['2'])
  })

  it('combines the query and status filters', () => {
    expect(
      filterStudents(students, ' reyes ', 'With Lackings').map((item) => item.student_id),
    ).toEqual(['3'])
    expect(filterStudents(students, 'reyes', 'Cleared')).toEqual([])
  })

  it('matches all students when the query is empty or whitespace', () => {
    expect(filterStudents(students, '   ', 'all')).toHaveLength(3)
  })

  it('sorts names ascending without case sensitivity', () => {
    expect(filterStudents(students, '', 'all').map((item) => item.full_name)).toEqual([
      'Carlos Reyes',
      'Juan Dela Cruz',
      'maria Santos',
    ])
  })
})
