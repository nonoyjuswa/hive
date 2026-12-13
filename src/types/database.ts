// Shared TypeScript descriptions for the database tables used by React.
export type UserRole = 'mayor' | 'officer'
export type ClearanceCategory = 'student_council' | 'minor_org' | 'class'
export type ItemType = 'fee' | 'penalty' | 'requirement' | 'other'
export type ItemStatus = string
export type StatusColor = 'green' | 'red' | 'yellow' | 'blue' | 'orange' | 'gray' | 'purple' | 'pink'
export type StatusScope = 'core' | 'optional' | 'task'

export interface ClearanceStatus {
  id: string
  key: ItemStatus
  name: string
  color: StatusColor
  definition: string
  blocks_clearance: boolean
  needs_follow_up: boolean
  requires_note: boolean
  scope: StatusScope
  task_id: string | null
  sort: number
  is_active: boolean
}

export interface TaskLink {
  label: string
  url: string
}

export interface SourceLink {
  category: ClearanceCategory
  label: string
  url: string | null
}

export interface ClearanceTask {
  id: string
  category: ClearanceCategory
  org_id: string | null
  type_tag: ItemType
  title: string
  description: string | null
  amount: number | null
  due_date: string | null
  links: TaskLink[]
  applies_to: 'all' | 'regular' | 'irregular' | 'selected'
  is_system: boolean
  system_key: string | null
  created_at: string
  created_by: string | null
}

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
  task_id: string
  status_id: string
  category: ClearanceCategory
  org_id: string | null
  item_type: ItemType
  title: string
  description: string | null
  amount: number
  amount_paid: number
  is_settled: boolean
  status: ItemStatus
  note: string | null
  link: string | null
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

export interface TaskImportRow {
  row: number
  student_number?: string
  full_name?: string
  last_name?: string
  first_name?: string
  status?: string
  amount_paid?: number
  receipt_ref?: string
  paid_on?: string
  note?: string
}

export interface TaskImportPreviewRow {
  row: number
  student_name: string
  student_number: string
  old_amount_paid: number
  new_amount_paid: number
  old_status: string
  new_status: string
}

export interface TaskImportResult {
  ok: boolean
  dry_run: boolean
  updated: number
  unchanged: number
  errors: ImportError[]
  errors_truncated: boolean
  preview: TaskImportPreviewRow[]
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
  task_id: string
  category: ClearanceCategory
  source_label: string
  org_name: string | null
  title: string
  description: string | null
  amount: number
  amount_paid: number
  item_type: ItemType
  type_tag: ItemType
  is_system?: boolean
  due_date: string | null
  task_links: TaskLink[]
  link: string | null
  is_settled: boolean
  status: Pick<ClearanceStatus, 'key' | 'name' | 'color' | 'definition'>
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
  legend: Array<Pick<ClearanceStatus, 'key' | 'name' | 'color' | 'definition'>>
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
  events: Array<{
    key: string
    label: string
    session_count: number
    absences: number
  }>
  offsets: Array<{
    key: string
    label: string
    done: boolean
  }>
  total_penalties: number
  imported_at: string
  sheet_url: string | null
}

export interface PenaltyImportRow {
  row: number
  last_name: string
  first_name: string
  cells: Record<string, number | boolean>
}

export interface PenaltyEventSettings {
  key: string
  label: string
}

export interface PenaltyColumn {
  id: string
  key: string
  label: string
  kind: 'attendance' | 'offset'
  event_key: string | null
  sort: number
  is_active: boolean
}

export type StudentPenaltyDetail =
  | {
      ok: true
      student: {
        id: string
        full_name: string
        student_number: string
      }
      has_record: boolean
      absences: number
      offsets_done: number
      total_penalties: number
      estimated_cost: number
      events: Array<{ key: string; label: string; absences: number }>
      attendance: Array<{ key: string; label: string; event_key: string; value: 0 | 1 }>
      offsets: Array<{ key: string; label: string; done: boolean }>
      imported_at: string | null
      source_filename: string | null
      sheet_url: string | null
    }
  | {
      ok: false
      reason: 'not_authorized' | 'not_found'
    }

export interface PenaltyTierCount {
  id: string
  min_penalties: number
  max_penalties: number | null
  count: number
}

export interface PenaltyTierCounts {
  zero_penalty_count: number
  tiers: PenaltyTierCount[]
}

export interface PenaltyImportResult {
  ok: boolean
  dry_run: boolean
  inserted: number
  updated: number
  deleted: number
  skipped: number
  errors: Array<{ row: number; message: string }>
  errors_truncated: boolean
  source_filename?: string | null
  columns_added?: number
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
