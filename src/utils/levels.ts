import type { ClearanceCategory } from '../types/database'

export interface ClearanceLevel {
  category: ClearanceCategory
  label: string
}

export const CLEARANCE_LEVELS: ClearanceLevel[] = [
  { category: 'student_council', label: 'Student Council (CCISC)' },
  { category: 'minor_org', label: 'Organization (CSS)' },
  { category: 'class', label: 'Class (BSCS 4B)' },
]

export function levelLabel(category: ClearanceCategory): string {
  return CLEARANCE_LEVELS.find((level) => level.category === category)?.label ?? category
}
