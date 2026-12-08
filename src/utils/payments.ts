export function amountRemaining(item: {
  amount: number | string
  amount_paid?: number | string | null
  status?: unknown
}) {
  const amount = Number(item.amount)
  const paid = Number(item.amount_paid ?? 0)
  if (!Number.isFinite(amount) || amount <= 0) return 0
  if (!Number.isFinite(paid) || paid <= 0) return amount
  return Math.max(amount - paid, 0)
}

export function isPartiallyPaid(item: {
  amount: number | string
  amount_paid?: number | string | null
  status?: unknown
}) {
  const amount = Number(item.amount)
  const paid = Number(item.amount_paid ?? 0)
  return Number.isFinite(amount) &&
    Number.isFinite(paid) &&
    amount > 0 &&
    paid > 0 &&
    paid < amount &&
    (typeof item.status === 'string'
      ? item.status
      : typeof item.status === 'object' && item.status !== null
        ? (item.status as { key?: string }).key
        : undefined) !== 'complete'
}
