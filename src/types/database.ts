// Shared TypeScript descriptions for the database tables used by React.
export type UserRole = 'mayor' | 'officer'
export type ClearanceCategory = 'student_council' | 'minor_org' | 'class'
export type ItemType = 'fee' | 'penalty' | 'requirement'
export type ItemStatus = 'complete' | 'lacking' | 'pending' | 'exempt'

export interface ProfilePermissions {
  categories: ClearanceCategory[]
  orgs: string[]
  can_edit_financial: boolean
  can_edit_requirements: boolean
}

export interface Profile {
  id: string
  full_name: string | null
  role: UserRole
  permissions: ProfilePermissions
  created_at: string
}

export interface Organization {
  id: string
  name: string
  created_at: string
}

export interface Student {
  id: string
  student_number: string
  full_name: string
  last_name: string
  first_name: string
  student_type: 'regular' | 'irregular'
  is_active: boolean
  created_at: string
}

export interface ClearanceItem {
  id: string
  student_id: string
  category: ClearanceCategory
  org_id: string | null
  item_type: ItemType
  title: string
  description: string | null
  amount: number
  is_settled: boolean
  status: ItemStatus
  note: string | null
  receipt_ref: string | null
  paid_on: string | null
  receipt_amount: number | null
  verified_by: string | null
  verified_at: string | null
  source: 'new' | 'legacy'
  created_at: string
  updated_at: string
}

export interface AuditLog {
  id: string
  actor_id: string | null
  actor_name: string | null
  actor_role: string | null
  student_id: string | null
  student_name: string | null
  category: string | null
  action_summary: string
  old_value: Record<string, unknown> | null
  new_value: Record<string, unknown> | null
  created_at: string
}

export type OfficerPermissions = ProfilePermissions

export interface OfficerRow {
  id: string
  email: string | null
  full_name: string | null
  role: UserRole
  permissions: OfficerPermissions
  created_at: string
  last_sign_in_at: string | null
}

export type AuditLogRow = AuditLog

export interface PublicStudentSummary {
  student_id: string
  student_number: string
  full_name: string
  status: 'Cleared' | 'With Lackings'
  items_remaining: number
}

export interface PublicClassProgress {
  cleared_count: number
  total_count: number
  percent: number
}

export interface StudentBreakdownItem {
  category: ClearanceCategory
  org_id: string | null
  org_name: string | null
  title: string
  description: string | null
  amount: number
  item_type: ItemType
  is_settled: boolean
}

export interface StudentBreakdown {
  student_id: string
  student_number: string
  full_name: string
  status: 'Cleared' | 'With Lackings'
  total_balance_due: number
  items: StudentBreakdownItem[]
}

export interface ImportError {
  row: number
  message: string
}

export interface ImportResult {
  ok: boolean
  dry_run: boolean
  inserted: number
  updated: number
  skipped: number
  errors: ImportError[]
  errors_truncated?: boolean
  orgs_created?: number
}

export interface StudentImportRow {
  row: number
  student_number: string
  last_name: string
  first_name: string
  student_type: 'regular' | 'irregular'
}

export interface ClearanceItemImportRow {
  row: number
  student_number: string
  category: ClearanceCategory
  organization: string
  item_type: ItemType
  title: string
  description: string
  amount: number
  is_settled: boolean
  status?: ItemStatus
  note?: string
  receipt_ref?: string
  paid_on?: string
}

export interface LookupItem {
  id: string
  category: ClearanceCategory
  org_name: string | null
  title: string
  description: string | null
  amount: number
  item_type: ItemType
  is_settled: boolean
  status: ItemStatus
  note: string | null
  receipt_ref: string | null
  paid_on: string | null
  receipt_amount: number | null
  source: 'new' | 'legacy'
}

export interface StudentLookupResult {
  ok: true
  student: {
    student_number: string
    full_name: string
    status: 'Cleared' | 'With Lackings'
    has_pin: boolean
  }
  total_balance_due: number
  items: LookupItem[]
  last_updated: string | null
  penalty?: StudentPenalty | null
}

export interface PenaltyTierItem {
  sort: number
  item_name: string
  qty: number
  unit_price: number
  detail: string | null
}

export interface PenaltyTier {
  id: string
  option: 'individual' | 'group'
  min_penalties: number
  max_penalties: number | null
  items: PenaltyTierItem[]
}

export interface StudentPenalty {
  absences: number
  u_week: number
  general_assembly: number
  alt_tab: number
  voting_done: boolean
  designs_prep_done: boolean
  designs_setup_done: boolean
  total_penalties: number
  imported_at: string
}

export interface PenaltyImportRow {
  row: number
  last_name: string
  first_name: string
  absences: number
  u_week: number
  general_assembly: number
  alt_tab: number
  voting_done: boolean
  designs_prep_done: boolean
  designs_setup_done: boolean
}

export interface MistakeReport {
  id: string
  student_id: string
  item_id: string | null
  message: string
  status: 'open' | 'resolved'
  created_at: string
  resolved_at: string | null
  resolved_by: string | null
}

export interface SystemReview {
  id: string
  rating: number
  comment: string | null
  created_at: string
}
