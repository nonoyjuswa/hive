import type { ClearanceStatus, ItemType } from '../../types/database'
import { statusPalette } from '../../utils/statusPalette'

type StatusDisplay = Pick<ClearanceStatus, 'name' | 'color'>

const legacyStatuses: Record<string, StatusDisplay> = {
  complete: { name: 'Complete', color: 'green' },
  lacking: { name: 'Lacking', color: 'red' },
  pending: { name: 'Pending', color: 'yellow' },
  exempt: { name: 'Exempt', color: 'gray' },
}

export function ItemStatusCapsule({
  status,
}: {
  status: StatusDisplay | string
  itemType?: ItemType
}) {
  const display = typeof status === 'string'
    ? legacyStatuses[status] ?? { name: status, color: 'gray' as const }
    : status
  const { classes, Icon } = statusPalette(display.color)

  return (
    <span className={`inline-flex min-h-7 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${classes}`}>
      <Icon aria-hidden="true" size={14} />
      {display.name}
    </span>
  )
}
