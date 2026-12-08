import { CheckCircle2, CircleDashed, Clock3, MinusCircle } from 'lucide-react'
import type { ItemStatus, ItemType } from '../../types/database'
import { statusLabel, statusTokens } from '../../utils/itemStatus'

export function ItemStatusCapsule({ status, itemType }: { status: ItemStatus; itemType: ItemType }) {
  const Icon = status === 'complete'
    ? CheckCircle2
    : status === 'pending'
      ? Clock3
      : status === 'exempt'
        ? MinusCircle
        : CircleDashed
  return (
    <span className={`inline-flex min-h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold ${statusTokens(status)}`}>
      <Icon aria-hidden="true" size={13} />
      {statusLabel(status, itemType)}
    </span>
  )
}
