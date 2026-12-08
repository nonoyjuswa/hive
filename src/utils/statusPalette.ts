import {
  CheckCircle2,
  Circle,
  CircleAlert,
  Clock3,
  HelpCircle,
  MinusCircle,
  type LucideIcon,
} from 'lucide-react'
import type { ClearanceStatus, StatusColor } from '../types/database'

export interface StatusPaletteEntry {
  classes: string
  Icon: LucideIcon
}

export const STATUS_PALETTE: Record<StatusColor, StatusPaletteEntry> = {
  green: { classes: 'border-emerald-200 bg-emerald-50 text-emerald-900', Icon: CheckCircle2 },
  red: { classes: 'border-rose-200 bg-rose-50 text-rose-900', Icon: CircleAlert },
  yellow: { classes: 'border-amber-200 bg-amber-50 text-amber-950', Icon: Clock3 },
  blue: { classes: 'border-sky-200 bg-sky-50 text-sky-900', Icon: Circle },
  orange: { classes: 'border-orange-200 bg-orange-50 text-orange-950', Icon: CircleAlert },
  gray: { classes: 'border-slate-200 bg-slate-100 text-slate-800', Icon: MinusCircle },
  purple: { classes: 'border-purple-200 bg-purple-50 text-purple-900', Icon: HelpCircle },
  pink: { classes: 'border-pink-200 bg-pink-50 text-pink-900', Icon: Circle },
}

export function statusPalette(color: string): StatusPaletteEntry {
  return STATUS_PALETTE[color as StatusColor] ?? STATUS_PALETTE.gray
}

export function statusBlocksClearance(status: Pick<ClearanceStatus, 'blocks_clearance'>): boolean {
  return status.blocks_clearance
}

export function statusNeedsFollowUp(status: Pick<ClearanceStatus, 'needs_follow_up'>): boolean {
  return status.needs_follow_up
}
