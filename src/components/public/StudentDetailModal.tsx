import { useEffect, useRef, useState, type RefObject } from 'react'
import { AlertCircle, Check, X } from 'lucide-react'
import { useStudentBreakdown } from '../../hooks/useStudentBreakdown'
import type {
  ClearanceCategory,
  ItemType,
  PublicStudentSummary,
  StudentBreakdownItem,
} from '../../types/database'
import { formatPeso } from '../../utils/currency'
import { StatusBadge } from '../ui/StatusBadge'

interface StudentDetailModalProps {
  studentId: string
  student: PublicStudentSummary
  triggerRef: RefObject<HTMLButtonElement | null>
  onClose: () => void
}

const categories: { value: ClearanceCategory; label: string }[] = [
  { value: 'student_council', label: 'Student Council' },
  { value: 'minor_org', label: 'Minor Orgs' },
  { value: 'class', label: 'Class' },
]

const itemTypes: ItemType[] = ['fee', 'penalty', 'requirement']

function isUnsettled(item: StudentBreakdownItem) {
  return !item.is_settled
}

function ItemState({ item }: { item: StudentBreakdownItem }) {
  const label =
    item.item_type === 'requirement'
      ? item.is_settled
        ? 'Done'
        : 'Missing'
      : item.is_settled
        ? 'Paid'
        : 'Unpaid'
  const settled = item.is_settled

  return (
    <span
      className={`inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full px-2.5 text-xs font-semibold ${
        settled
          ? 'bg-emerald-50 text-emerald-800'
          : 'bg-amber-50 text-amber-900'
      }`}
    >
      {settled && <Check aria-hidden="true" size={13} />}
      {label}
    </span>
  )
}

function ItemGroup({
  type,
  items,
}: {
  type: ItemType
  items: StudentBreakdownItem[]
}) {
  const groupItems = items.filter((item) => item.item_type === type)
  if (groupItems.length === 0) return null

  const heading =
    type === 'fee' ? 'Fees' : type === 'penalty' ? 'Penalties' : 'Requirements'

  return (
    <section className="space-y-2.5">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {heading}
      </h4>
      {groupItems.map((item, index) => (
        <article
          key={`${item.category}-${item.org_id ?? 'none'}-${item.title}-${index}`}
          className="rounded-xl border border-slate-200 bg-white p-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h5 className="break-words font-medium text-slate-900">{item.title}</h5>
              {item.description && (
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-slate-600">
                  {item.description}
                </p>
              )}
            </div>
            <ItemState item={item} />
          </div>
          {item.item_type !== 'requirement' && (
            <p className="mt-3 text-sm font-semibold tabular-nums text-slate-800">
              {formatPeso(Number(item.amount))}
            </p>
          )}
        </article>
      ))}
    </section>
  )
}

function CategoryItems({
  category,
  items,
}: {
  category: ClearanceCategory
  items: StudentBreakdownItem[]
}) {
  if (items.length === 0) {
    return (
      <p className="rounded-xl bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
        Nothing recorded here.
      </p>
    )
  }

  if (category !== 'minor_org') {
    return (
      <div className="space-y-5">
        {itemTypes.map((type) => (
          <ItemGroup key={type} type={type} items={items} />
        ))}
      </div>
    )
  }

  const organizationGroups = items.reduce<Map<string, StudentBreakdownItem[]>>(
    (groups, item) => {
      const organization = item.org_name ?? 'Other organization'
      const group = groups.get(organization) ?? []
      group.push(item)
      groups.set(organization, group)
      return groups
    },
    new Map(),
  )

  return (
    <div className="space-y-6">
      {[...organizationGroups.entries()].map(([organization, orgItems]) => (
        <section key={organization} className="space-y-3">
          <h3 className="border-b border-slate-200 pb-2 text-sm font-semibold text-slate-800">
            {organization}
          </h3>
          <div className="space-y-5">
            {itemTypes.map((type) => (
              <ItemGroup key={type} type={type} items={orgItems} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

export function StudentDetailModal({
  studentId,
  student,
  triggerRef,
  onClose,
}: StudentDetailModalProps) {
  const { data, loading, error, refetch } = useStudentBreakdown(studentId)
  const [activeCategory, setActiveCategory] =
    useState<ClearanceCategory>('student_council')
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const bodyAlreadyLocked = document.body.classList.contains('modal-open')
    const triggeringButton = triggerRef.current
    document.body.classList.add('modal-open')
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }

      if (event.key === 'Tab' && dialogRef.current) {
        const focusableElements = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        )
        const first = focusableElements[0]
        const last = focusableElements[focusableElements.length - 1]

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first?.focus()
        }
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (!bodyAlreadyLocked) document.body.classList.remove('modal-open')
      triggeringButton?.focus()
    }
  }, [onClose, triggerRef])

  const breakdownItems = data?.items ?? []
  const selectedItems = breakdownItems.filter(
    (item) => item.category === activeCategory,
  )
  const unsettledCounts = Object.fromEntries(
    categories.map(({ value }) => [
      value,
      breakdownItems.filter(
        (item) => item.category === value && isUnsettled(item),
      ).length,
    ]),
  ) as Record<ClearanceCategory, number>
  const lackingFees = breakdownItems
    .filter((item) => item.item_type === 'fee' && !item.is_settled)
    .reduce((sum, item) => sum + Number(item.amount), 0)
  const penalties = breakdownItems
    .filter((item) => item.item_type === 'penalty' && !item.is_settled)
    .reduce((sum, item) => sum + Number(item.amount), 0)
  const balanceDue = Number(data?.total_balance_due ?? lackingFees + penalties)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] md:items-center md:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="student-detail-title"
        tabIndex={-1}
        className="modal-sheet-in flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl outline-none md:rounded-2xl"
      >
        <header className="shrink-0 border-b border-slate-200 px-5 pb-4 pt-5 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2
                id="student-detail-title"
                className="break-words text-xl font-semibold tracking-tight text-slate-950"
              >
                {data?.full_name ?? student.full_name}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Student ID: {data?.student_number ?? student.student_number}
              </p>
              <div className="mt-3">
                <StatusBadge status={data?.status ?? student.status} />
              </div>
            </div>
            <button
              ref={closeButtonRef}
              type="button"
              onClick={onClose}
              aria-label="Close student details"
              className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-slate-200"
            >
              <X aria-hidden="true" size={20} />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">
          {loading ? (
            <div aria-label="Loading student details" className="space-y-4">
              <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
              <div className="h-12 animate-pulse rounded-xl bg-slate-100" />
              <div className="h-36 animate-pulse rounded-xl bg-slate-100" />
            </div>
          ) : error ? (
            <div
              role="alert"
              className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-center"
            >
              <AlertCircle aria-hidden="true" className="mx-auto text-amber-700" size={24} />
              <p className="mt-2 text-sm text-amber-950">{error}</p>
              <button
                type="button"
                onClick={refetch}
                className="mt-4 min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-700"
              >
                Retry
              </button>
            </div>
          ) : !data ? (
            <p role="status" className="rounded-xl bg-slate-50 p-5 text-sm text-slate-600">
              Student details are unavailable. The student may no longer be active.
            </p>
          ) : (
            <>
              <section className="rounded-2xl bg-slate-950 p-5 text-white">
                <p className="text-sm font-medium text-slate-300">Total Balance Due</p>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                  {formatPeso(balanceDue)}
                </p>
                <p className="mt-2 text-sm text-slate-300">
                  Lacking fees {formatPeso(lackingFees)} + Penalties {formatPeso(penalties)}
                </p>
                {data.status === 'Cleared' && (
                  <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-3 py-1 text-sm font-medium text-emerald-200">
                    <Check aria-hidden="true" size={15} />
                    All clear
                  </p>
                )}
              </section>

              <div
                role="tablist"
                aria-label="Clearance category"
                className="mt-5 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1"
              >
                {categories.map(({ value, label }) => {
                  const selected = activeCategory === value
                  return (
                    <button
                      key={value}
                      id={`tab-${value}`}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      aria-controls="student-category-panel"
                      onClick={() => setActiveCategory(value)}
                      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold transition sm:text-sm ${
                        selected
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-950'
                      }`}
                    >
                      <span className="truncate">{label}</span>
                      <span
                        aria-label={`${unsettledCounts[value]} unsettled items`}
                        className={`min-w-5 rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                          unsettledCounts[value] > 0
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {unsettledCounts[value]}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div
                id="student-category-panel"
                role="tabpanel"
                aria-labelledby={`tab-${activeCategory}`}
                className="mt-5 pb-2"
              >
                <CategoryItems category={activeCategory} items={selectedItems} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
