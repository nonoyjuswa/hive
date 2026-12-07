import { Search, X } from 'lucide-react'
import type { StudentStatusFilter } from '../../utils/filterStudents'

const filters: { value: StudentStatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'Cleared', label: 'Cleared' },
  { value: 'With Lackings', label: 'With Lackings' },
]

interface SearchFilterBarProps {
  query: string
  status: StudentStatusFilter
  onQueryChange: (value: string) => void
  onStatusChange: (value: StudentStatusFilter) => void
}

export function SearchFilterBar({
  query,
  status,
  onQueryChange,
  onStatusChange,
}: SearchFilterBarProps) {
  return (
    <section aria-label="Search and filter students" className="space-y-3">
      <label className="relative block">
        <Search
          aria-hidden="true"
          size={18}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
        />
        <span className="sr-only">Search name or student ID</span>
        <input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search name or student ID"
          className="h-12 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-12 text-base text-slate-900 shadow-sm outline-none transition focus:border-slate-400 focus:ring-4 focus:ring-slate-100"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label="Clear search"
            className="absolute right-1 top-1 size-10 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X aria-hidden="true" className="mx-auto" size={18} />
          </button>
        )}
      </label>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {filters.map((filter) => {
          const selected = status === filter.value
          return (
            <button
              key={filter.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onStatusChange(filter.value)}
              className={`min-h-11 rounded-full border px-4 text-sm font-medium transition ${
                selected
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              {filter.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}
