import type { PublicStudentSummary } from '../types/database'

export type StudentStatusFilter = 'all' | 'Cleared' | 'With Lackings'

function normalize(value: string) {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
}

export function filterStudents<T extends PublicStudentSummary>(
  students: T[],
  query: string,
  status: StudentStatusFilter,
): T[] {
  const normalizedQuery = normalize(query)

  return students
    .filter((student) => {
      const matchesQuery =
        !normalizedQuery ||
        normalize(student.full_name).includes(normalizedQuery) ||
        normalize(student.student_number).includes(normalizedQuery)
      const matchesStatus = status === 'all' || student.status === status
      return matchesQuery && matchesStatus
    })
    .sort((first, second) =>
      first.full_name.localeCompare(second.full_name, undefined, {
        sensitivity: 'base',
      }),
    )
}
