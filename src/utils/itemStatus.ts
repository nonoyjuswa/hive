import type { ItemStatus, ItemType } from '../types/database'

export function statusLabel(status: ItemStatus, itemType: ItemType): string {
  if (status === 'pending') return 'Pending'
  if (status === 'exempt') return 'Exempt'
  if (status === 'complete') return itemType === 'requirement' ? 'Done' : 'Paid'
  return itemType === 'requirement' ? 'Missing' : 'Unpaid'
}

export function isBlocking(status: ItemStatus): boolean {
  return status === 'lacking' || status === 'pending'
}

export function statusTokens(status: ItemStatus): string {
  if (status === 'complete') return 'bg-emerald-50 text-emerald-800 border-emerald-200'
  if (status === 'pending') return 'bg-amber-50 text-amber-900 border-amber-200'
  if (status === 'exempt') return 'bg-slate-100 text-slate-700 border-slate-200'
  return 'bg-rose-50 text-rose-800 border-rose-200'
}

export function parseStatusAlias(value: unknown): ItemStatus | null {
  const key = String(value ?? '').trim().toLowerCase()
  if (['green', 'complete', 'completed', 'paid', 'done', 'true'].includes(key)) return 'complete'
  if (['red', 'lacking', 'unpaid', 'missing', 'false'].includes(key)) return 'lacking'
  if (['yellow', 'pending'].includes(key)) return 'pending'
  if (['gray', 'grey', 'exempt', 'not received'].includes(key)) return 'exempt'
  if (!key) return null
  return null
}
