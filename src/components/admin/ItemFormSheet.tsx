import { useEffect, useRef, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import type {
  ClearanceCategory,
  ClearanceItem,
  ItemType,
  Organization,
  ItemStatus,
} from '../../types/database'
import type { ItemInput, MutationResult } from '../../hooks/useAdminStudent'

interface ItemFormSheetProps {
  category: ClearanceCategory
  orgId: string | null
  itemType: ItemType
  organizations: Organization[]
  item?: ClearanceItem
  onClose: () => void
  onSave: (input: ItemInput) => Promise<MutationResult>
}

const typeLabels: Record<ItemType, string> = {
  fee: 'Fee',
  penalty: 'Penalty',
  requirement: 'Requirement',
}

const categoryLabels: Record<ClearanceCategory, string> = {
  student_council: 'Student Council',
  minor_org: 'Minor Organization',
  class: 'Class',
}

export function ItemFormSheet({
  category,
  orgId,
  itemType,
  organizations,
  item,
  onClose,
  onSave,
}: ItemFormSheetProps) {
  const isEditing = Boolean(item)
  const [title, setTitle] = useState(item?.title ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [amount, setAmount] = useState(
    itemType === 'requirement' ? '0' : String(item?.amount ?? ''),
  )
  const [status, setStatus] = useState<ItemStatus>(item?.status ?? 'lacking')
  const [note, setNote] = useState(item?.note ?? '')
  const [receiptRef, setReceiptRef] = useState(item?.receipt_ref ?? '')
  const [paidOn, setPaidOn] = useState(item?.paid_on ?? '')
  const [receiptAmount, setReceiptAmount] = useState(
    item?.receipt_amount != null ? String(item.receipt_amount) : (itemType === 'requirement' ? '0' : String(item?.amount ?? '')),
  )
  const [legacy, setLegacy] = useState(item?.source === 'legacy')
  const [selectedOrgId, setSelectedOrgId] = useState(
    item?.org_id ?? orgId ?? organizations[0]?.id ?? '',
  )
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const closeRef = useRef(onClose)

  useEffect(() => {
    closeRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const bodyAlreadyLocked = document.body.classList.contains('modal-open')
    document.body.classList.add('modal-open')
    titleRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') closeRef.current()
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (!bodyAlreadyLocked) document.body.classList.remove('modal-open')
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)

    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setFormError('Enter a title for this item.')
      return
    }

    const parsedAmount =
      itemType === 'requirement' ? 0 : Number.parseFloat(amount)
    if (
      itemType !== 'requirement' &&
      (!amount.trim() ||
        !/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) ||
        !Number.isFinite(parsedAmount) ||
        parsedAmount < 0)
    ) {
      setFormError('Enter an amount of zero or more with up to 2 decimal places.')
      return
    }

    if (category === 'minor_org' && !selectedOrgId) {
      setFormError('Choose an organization for this item.')
      return
    }
    if (status === 'exempt' && !note.trim()) {
      setFormError('Exempt items require a note.')
      return
    }
    if (itemType !== 'requirement' && status === 'complete' && !legacy) {
      if (!receiptRef.trim() || !paidOn) {
        setFormError('Paid fees and penalties require a receipt reference and date.')
        return
      }
      if (!receiptAmount.trim() || !/^\d+(?:\.\d{1,2})?$/.test(receiptAmount.trim())) {
        setFormError('Enter a valid receipt amount.')
        return
      }
    }

    setSaving(true)
    const result = await onSave({
      category,
      org_id: category === 'minor_org' ? selectedOrgId : null,
      item_type: itemType,
      title: trimmedTitle,
      description,
      amount: parsedAmount,
      status,
      note,
      receipt_ref: receiptRef,
      paid_on: paidOn,
      receipt_amount: itemType === 'requirement' ? 0 : Number(receiptAmount || parsedAmount),
      legacy,
    })
    setSaving(false)
    if (!result.ok) {
      setFormError(result.error ?? 'The item could not be saved.')
      return
    }
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/45 p-0 backdrop-blur-[2px] md:items-center md:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-form-title"
        className="modal-sheet-in max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white shadow-2xl md:rounded-2xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <h2 id="item-form-title" className="text-lg font-semibold text-slate-950">
              {isEditing ? 'Edit clearance item' : 'Add clearance item'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {categoryLabels[category]} · {typeLabels[itemType]}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close item form"
            onClick={onClose}
            disabled={saving}
            className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X aria-hidden="true" size={19} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-5 sm:px-6">
          <label className="block space-y-1.5 text-sm font-medium text-slate-800">
            Item type
            <select
              value={itemType}
              disabled
              className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-700 disabled:opacity-100"
            >
              <option value={itemType}>{typeLabels[itemType]}</option>
            </select>
          </label>

          {category === 'minor_org' && (
            <label className="block space-y-1.5 text-sm font-medium text-slate-800">
              Organization
              <select
                required
                value={selectedOrgId}
                disabled={isEditing}
                onChange={(event) => setSelectedOrgId(event.target.value)}
                className="h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base outline-none focus:border-slate-500 focus:ring-4 focus:ring-slate-100 disabled:bg-slate-50 disabled:opacity-100"
              >
                <option value="" disabled>Choose an organization</option>
                {organizations.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-1.5 text-sm font-medium text-slate-800">
            Title
            <input
              ref={titleRef}
              required
              maxLength={160}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base outline-none focus:border-slate-500 focus:ring-4 focus:ring-slate-100"
            />
          </label>

          <label className="block space-y-1.5 text-sm font-medium text-slate-800">
            Description or reason
            <textarea
              rows={3}
              maxLength={1000}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-slate-500 focus:ring-4 focus:ring-slate-100"
            />
          </label>

          {itemType !== 'requirement' && (
            <label className="block space-y-1.5 text-sm font-medium text-slate-800">
              Amount (PHP)
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                required
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                aria-describedby={formError ? 'item-form-error' : undefined}
                className="h-12 w-full rounded-xl border border-slate-300 px-3 text-base tabular-nums outline-none focus:border-slate-500 focus:ring-4 focus:ring-slate-100"
              />
              <span className="block text-xs font-normal text-slate-500">
                Use zero or more, with no more than two decimal places.
              </span>
            </label>
          )}

          <fieldset>
            <legend className="text-sm font-semibold text-slate-800">Status</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([
                ['complete', itemType === 'requirement' ? 'Done' : 'Paid'],
                ['lacking', itemType === 'requirement' ? 'Missing' : 'Unpaid'],
                ['pending', 'Pending'],
                ['exempt', 'Exempt'],
              ] as [ItemStatus, string][]).map(([value, label]) => (
                <label key={value} className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 text-sm font-semibold ${status === value ? 'border-slate-950 bg-slate-50 text-slate-950' : 'border-slate-200 text-slate-600'}`}>
                  <input type="radio" name="item-status" value={value} checked={status === value} onChange={() => setStatus(value)} className="size-4" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>

          <label className="block space-y-1.5 text-sm font-medium text-slate-800">
            Note {status === 'exempt' && <span className="text-rose-700">(required for exempt)</span>}
            <textarea rows={2} maxLength={300} value={note} onChange={(event) => setNote(event.target.value)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base" />
          </label>

          {itemType !== 'requirement' && (
            <div className="space-y-3 rounded-xl border border-slate-200 p-4">
              <label className="flex min-h-12 items-center gap-3 text-sm font-semibold">
                <input type="checkbox" checked={legacy} onChange={(event) => setLegacy(event.target.checked)} className="size-5" />
                Paid before the system (legacy)
              </label>
              {status === 'complete' && !legacy && (
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block text-sm font-medium">Receipt reference<input value={receiptRef} onChange={(event) => setReceiptRef(event.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
                  <label className="block text-sm font-medium">Date paid<input type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3" /></label>
                  <label className="block text-sm font-medium">Amount paid<input inputMode="decimal" value={receiptAmount} onChange={(event) => setReceiptAmount(event.target.value)} className="mt-1 h-12 w-full rounded-xl border border-slate-300 px-3 tabular-nums" /></label>
                </div>
              )}
            </div>
          )}

          {formError && (
            <p
              id="item-form-error"
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-900"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-12 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || (category === 'minor_org' && organizations.length === 0)}
              className="min-h-12 rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
            >
              {saving ? 'Saving…' : isEditing ? 'Save changes' : 'Add item'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
