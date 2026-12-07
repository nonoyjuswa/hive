import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  CircleAlert,
  LockKeyhole,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ItemFormSheet } from '../components/admin/ItemFormSheet'
import { Toast } from '../components/admin/Toast'
import { StatusBadge } from '../components/ui/StatusBadge'
import { useAdminStudent } from '../hooks/useAdminStudent'
import { useToast } from '../hooks/useToast'
import { useAuth } from '../contexts/AuthContext'
import type {
  ClearanceCategory,
  ClearanceItem,
  ItemType,
  Organization,
  Profile,
} from '../types/database'
import { formatPeso } from '../utils/currency'
import { canDeleteItem, canEditItem } from '../utils/permissions'
import { calculateStudentStatus } from '../utils/status'

const categories: { value: ClearanceCategory; label: string }[] = [
  { value: 'student_council', label: 'Student Council' },
  { value: 'minor_org', label: 'Minor Orgs' },
  { value: 'class', label: 'Class' },
]

const itemTypes: { value: ItemType; label: string; plural: string }[] = [
  { value: 'fee', label: 'Fee', plural: 'Fees' },
  { value: 'penalty', label: 'Penalty', plural: 'Penalties' },
  { value: 'requirement', label: 'Requirement', plural: 'Requirements' },
]

interface FormSelection {
  category: ClearanceCategory
  orgId: string | null
  itemType: ItemType
  item?: ClearanceItem
}

interface ClearanceItemSectionProps {
  category: ClearanceCategory
  orgId: string | null
  itemType: ItemType
  items: ClearanceItem[]
  profile: Profile | null
  mayor: boolean
  pendingItemIds: Set<string>
  onAdd: () => void
  onEdit: (item: ClearanceItem) => void
  onToggle: (item: ClearanceItem) => void
  onDelete: (item: ClearanceItem) => void
}

function ClearanceItemSection({
  category,
  orgId,
  itemType,
  items,
  profile,
  mayor,
  pendingItemIds,
  onAdd,
  onEdit,
  onToggle,
  onDelete,
}: ClearanceItemSectionProps) {
  const typeInfo = itemTypes.find((type) => type.value === itemType)!
  const canAdd = canEditItem(profile, {
    category,
    org_id: orgId,
    item_type: itemType,
  })

  return (
    <section className="space-y-3">
      <div className="flex min-h-12 items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800">{typeInfo.plural}</h3>
        {canAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Plus aria-hidden="true" size={16} />
            Add item
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl bg-slate-50 px-4 py-4 text-sm text-slate-500">
          No {typeInfo.plural.toLowerCase()} recorded.
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => {
            const editable = canEditItem(profile, item)
            const settledLabel =
              item.item_type === 'requirement'
                ? item.is_settled
                  ? 'Done'
                  : 'Missing'
                : item.is_settled
                  ? 'Paid'
                  : 'Unpaid'
            const toggleAction =
              item.item_type === 'requirement'
                ? item.is_settled
                  ? 'Mark as missing'
                  : 'Mark as done'
                : item.is_settled
                  ? 'Mark as unpaid'
                  : 'Mark as paid'

            return (
              <li
                key={item.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <h4 className="break-words font-semibold text-slate-950">
                      {item.title}
                    </h4>
                    {item.description && (
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-5 text-slate-600">
                        {item.description}
                      </p>
                    )}
                    <p className="mt-2 text-sm font-semibold tabular-nums text-slate-800">
                      {formatPeso(Number(item.amount))}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={item.is_settled}
                      aria-label={`${toggleAction}: ${item.title}`}
                      title={!editable ? 'No permission to edit this item' : undefined}
                      disabled={!editable || pendingItemIds.has(item.id)}
                      onClick={() => onToggle(item)}
                      className={`flex min-h-12 min-w-28 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-70 ${
                        item.is_settled
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-amber-200 bg-amber-50 text-amber-950'
                      }`}
                    >
                      {!editable && <LockKeyhole aria-hidden="true" size={16} />}
                      {item.is_settled && <Check aria-hidden="true" size={16} />}
                      {settledLabel}
                    </button>

                    {!editable && (
                      <span className="sr-only">No permission to edit this item</span>
                    )}
                    {editable && (
                      <button
                        type="button"
                        aria-label={`Edit ${item.title}`}
                        onClick={() => onEdit(item)}
                        className="flex size-12 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                      >
                        <Pencil aria-hidden="true" size={17} />
                      </button>
                    )}
                    {mayor && (
                      <button
                        type="button"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => onDelete(item)}
                        className="flex size-12 items-center justify-center rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50"
                      >
                        <Trash2 aria-hidden="true" size={17} />
                      </button>
                    )}
                  </div>
                </div>
                {!editable && (
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                    <LockKeyhole aria-hidden="true" size={13} />
                    No permission to edit this item
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export default function AdminStudentEditor() {
  const { studentId } = useParams<{ studentId: string }>()
  const { profile } = useAuth()
  const {
    student,
    items,
    organizations,
    loading,
    error,
    refetch,
    toggleSettled,
    addItem,
    updateItem,
    deleteItem,
    pendingItemIds,
  } = useAdminStudent(studentId, profile)
  const { toast, showToast, clearToast } = useToast()
  const [activeCategory, setActiveCategory] =
    useState<ClearanceCategory>('student_council')
  const [formSelection, setFormSelection] = useState<FormSelection | null>(null)
  const [itemToDelete, setItemToDelete] = useState<ClearanceItem | null>(null)
  const [deleting, setDeleting] = useState(false)

  const unsettledCount = items.filter((item) => !item.is_settled).length
  const totalBalanceDue = items
    .filter(
      (item) =>
        !item.is_settled &&
        (item.item_type === 'fee' || item.item_type === 'penalty'),
    )
    .reduce((sum, item) => sum + Number(item.amount), 0)
  const status = calculateStudentStatus(unsettledCount)
  const mayorCanDelete = canDeleteItem(profile)

  const availableOrganizations = useMemo(() => {
    if (profile?.role === 'mayor') return organizations
    const scopedOrganizationIds = profile?.permissions.orgs ?? []
    return organizations.filter((organization) =>
      scopedOrganizationIds.includes(organization.id),
    )
  }, [organizations, profile])

  async function handleToggle(item: ClearanceItem) {
    const nextValue = !item.is_settled
    const result = await toggleSettled(item.id, nextValue)
    if (!result.ok) {
      showToast(result.error ?? 'Not allowed to change this item.', 'error')
      return
    }

    const message =
      item.item_type === 'requirement'
        ? nextValue
          ? 'Marked as done.'
          : 'Marked as missing.'
        : nextValue
          ? 'Marked as paid.'
          : 'Marked as unpaid.'
    showToast(message)
  }

  async function handleSaveItem(input: Parameters<typeof addItem>[0]) {
    const currentForm = formSelection
    if (!currentForm) {
      return { ok: false, error: 'The item form is no longer open.' }
    }

    const result = currentForm.item
      ? await updateItem(currentForm.item.id, {
          title: input.title,
          description: input.description,
          amount: input.amount,
        })
      : await addItem(input)

    if (result.ok) showToast(currentForm.item ? 'Item updated.' : 'Item added.')
    else showToast(result.error ?? 'The item could not be saved.', 'error')
    return result
  }

  async function confirmDelete() {
    if (!itemToDelete) return
    setDeleting(true)
    const result = await deleteItem(itemToDelete.id)
    setDeleting(false)
    if (!result.ok) {
      showToast(result.error ?? 'The item could not be deleted.', 'error')
      return
    }
    showToast('Item deleted.')
    setItemToDelete(null)
  }

  function renderItemSections(category: ClearanceCategory, orgId: string | null) {
    return (
      <div className="space-y-6">
        {itemTypes.map(({ value }) => (
          <ClearanceItemSection
            key={`${category}-${orgId ?? 'none'}-${value}`}
            category={category}
            orgId={orgId}
            itemType={value}
            items={items.filter(
              (item) =>
                item.category === category &&
                item.org_id === orgId &&
                item.item_type === value,
            )}
            profile={profile}
            mayor={mayorCanDelete}
            pendingItemIds={pendingItemIds}
            onAdd={() =>
              setFormSelection({
                category,
                orgId,
                itemType: value,
              })
            }
            onEdit={(item) =>
              setFormSelection({
                category: item.category,
                orgId: item.org_id,
                itemType: item.item_type,
                item,
              })
            }
            onToggle={(item) => void handleToggle(item)}
            onDelete={setItemToDelete}
          />
        ))}
      </div>
    )
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50">
        <span className="text-sm text-slate-600">Loading student record…</span>
      </main>
    )
  }

  if (error || !student) {
    return (
      <main className="min-h-screen bg-slate-50 px-4 py-8">
        <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-white p-6">
          <p role="alert" className="text-sm text-rose-900">
            {error ?? 'This student was not found.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={refetch}
              className="min-h-12 rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white"
            >
              Try again
            </button>
            <Link
              to="/admin"
              className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700"
            >
              Back to dashboard
            </Link>
          </div>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl items-center px-4 sm:px-6 lg:px-8">
          <Link
            to="/admin"
            className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-slate-700 hover:text-slate-950"
          >
            <ArrowLeft aria-hidden="true" size={17} />
            Back to dashboard
          </Link>
        </div>
      </header>

      <div className="mx-auto w-full max-w-5xl px-4 pb-12 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="break-words text-2xl font-semibold tracking-tight text-slate-950">
                {student.full_name}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Student ID: {student.student_number}
              </p>
              <div className="mt-3">
                <StatusBadge status={status} />
              </div>
            </div>
            <div className="min-w-44 rounded-xl bg-slate-950 px-4 py-3 text-white">
              <p className="text-xs font-medium text-slate-300">Total balance due</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {formatPeso(totalBalanceDue)}
              </p>
            </div>
          </div>
        </section>

        <div
          role="tablist"
          aria-label="Clearance category"
          className="mt-6 grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1"
        >
          {categories.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={activeCategory === value}
              aria-controls="admin-category-panel"
              onClick={() => setActiveCategory(value)}
              className={`min-h-12 rounded-lg px-2 text-sm font-semibold transition ${
                activeCategory === value
                  ? 'bg-white text-slate-950 shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          id="admin-category-panel"
          role="tabpanel"
          className="mt-5 space-y-6"
        >
          {activeCategory === 'minor_org' ? (
            organizations.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                No organizations are available yet.
              </p>
            ) : (
              organizations.map((organization: Organization) => (
                <section
                  key={organization.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5"
                >
                  <h2 className="mb-5 text-base font-semibold text-slate-950">
                    {organization.name}
                  </h2>
                  {renderItemSections('minor_org', organization.id)}
                </section>
              ))
            )
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
              {renderItemSections(activeCategory, null)}
            </section>
          )}
        </div>
      </div>

      {formSelection && (
        <ItemFormSheet
          category={formSelection.category}
          orgId={formSelection.orgId}
          itemType={formSelection.itemType}
          organizations={
            formSelection.category === 'minor_org'
              ? availableOrganizations
              : []
          }
          item={formSelection.item}
          onClose={() => setFormSelection(null)}
          onSave={handleSaveItem}
        />
      )}

      {itemToDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !deleting) {
              setItemToDelete(null)
            }
          }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-item-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-700">
                <CircleAlert aria-hidden="true" size={20} />
              </span>
              <div>
                <h2 id="delete-item-title" className="font-semibold text-slate-950">
                  Delete this item?
                </h2>
                <p className="mt-2 break-words text-sm leading-5 text-slate-600">
                  “{itemToDelete.title}” will be removed. The database will keep an audit record.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close delete confirmation"
                onClick={() => setItemToDelete(null)}
                disabled={deleting}
                className="ml-auto flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X aria-hidden="true" size={18} />
              </button>
            </div>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                disabled={deleting}
                className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirmDelete()}
                disabled={deleting}
                className="min-h-12 rounded-xl bg-rose-700 px-4 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60"
              >
                {deleting ? 'Deleting…' : 'Delete item'}
              </button>
            </div>
          </section>
        </div>
      )}

      <Toast toast={toast} onDismiss={clearToast} />
    </main>
  )
}
