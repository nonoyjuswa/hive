import type { RefObject } from 'react'
import { ArrowUpRight, GraduationCap } from 'lucide-react'
import type { PublicStudentSummary } from '../../types/database'
import { StatusBadge } from '../ui/StatusBadge'

interface StudentListProps {
  students: PublicStudentSummary[]
  loading: boolean
  onSelect: (studentId: string) => void
  triggerRef: RefObject<HTMLButtonElement | null>
}

function remainingText(count: number) {
  if (count === 0) return 'All clear'
  return `${count} ${count === 1 ? 'item' : 'items'} remaining`
}

export function StudentList({
  students,
  loading,
  onSelect,
  triggerRef,
}: StudentListProps) {
  if (loading) {
    return (
      <div aria-label="Loading students" className="space-y-3">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white p-4 md:h-16"
          >
            <div className="h-full rounded-lg bg-slate-100" />
          </div>
        ))}
      </div>
    )
  }

  if (students.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-12 text-center">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <GraduationCap aria-hidden="true" size={22} />
        </div>
        <p className="mt-3 font-medium text-slate-800">No students match your search</p>
        <p className="mt-1 text-sm text-slate-500">Try another name, ID, or status.</p>
      </div>
    )
  }

  return (
    <>
      <div className="space-y-3 md:hidden">
        {students.map((student) => (
          <button
            key={student.student_id}
            type="button"
            onClick={(event) => {
              triggerRef.current = event.currentTarget
              onSelect(student.student_id)
            }}
            className="flex min-h-[88px] w-full items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold text-slate-950">
                {student.full_name}
              </span>
              <span className="mt-1 block text-sm text-slate-500">
                ID: {student.student_number}
              </span>
              <span className="mt-2 block text-sm font-medium text-slate-600">
                {remainingText(student.items_remaining)}
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-2">
              <StatusBadge status={student.status} />
              <ArrowUpRight aria-hidden="true" size={16} className="text-slate-400" />
            </span>
          </button>
        ))}
      </div>

      <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full border-collapse text-left">
          <thead className="bg-slate-50">
            <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <th scope="col" className="px-5 py-3.5">Student Name</th>
              <th scope="col" className="px-5 py-3.5">Student ID</th>
              <th scope="col" className="px-5 py-3.5">Status</th>
              <th scope="col" className="px-5 py-3.5">Remaining</th>
              <th scope="col" className="w-10 px-4 py-3.5"><span className="sr-only">Open details</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {students.map((student) => (
              <tr key={student.student_id} className="hover:bg-slate-50/80">
                <td className="px-3 py-1">
                  <button
                    type="button"
                    onClick={(event) => {
                      triggerRef.current = event.currentTarget
                      onSelect(student.student_id)
                    }}
                    className="flex min-h-12 w-full items-center rounded-lg px-2 text-left font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200"
                  >
                    {student.full_name}
                  </button>
                </td>
                <td className="px-5 py-3 text-sm text-slate-600">{student.student_number}</td>
                <td className="px-5 py-3"><StatusBadge status={student.status} /></td>
                <td className="px-5 py-3 text-sm font-medium text-slate-700">
                  {remainingText(student.items_remaining)}
                </td>
                <td className="px-4 py-3 text-slate-400">
                  <ArrowUpRight aria-hidden="true" size={17} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
