import type {
  ClearanceCategory,
  ItemType,
  Organization,
  Profile,
  OfficerPermissions,
} from '../types/database'

export interface ItemPermissionScope {
  category: ClearanceCategory
  org_id: string | null
  item_type: ItemType
  amount?: number | null
}

const categoryLabels: Record<ClearanceCategory, string> = {
  student_council: 'Student Council',
  minor_org: 'Minor Orgs',
  class: 'Class',
}

export function canEditItem(
  profile: Profile | null,
  item: ItemPermissionScope,
): boolean {
  if (!profile) return false
  if (profile.role === 'mayor') return true
  if (profile.role !== 'officer') return false

  const permissions = profile.permissions
  if (!permissions.categories?.includes(item.category)) return false
  if (
    item.category === 'minor_org' &&
    (!item.org_id || !permissions.orgs?.includes(item.org_id))
  ) {
    return false
  }

  const isFinancial =
    item.item_type === 'fee' ||
    item.item_type === 'penalty' ||
    Number(item.amount ?? 0) > 0
  if (!isFinancial) {
    return permissions.can_edit_requirements === true
  }
  return permissions.can_edit_financial === true
}

export function describePermissions(
  profile: Profile | null,
  organizations: Organization[],
): string[] {
  if (!profile || profile.role !== 'officer') return []

  const permissions = profile.permissions
  const categories = permissions.categories ?? []
  const assignedScopes = categories
    .filter((category) => category !== 'minor_org')
    .map((category) => categoryLabels[category])

  if (categories.includes('minor_org')) {
    const organizationNames = organizations
      .filter((organization) => permissions.orgs?.includes(organization.id))
      .map((organization) => organization.name)
    assignedScopes.push(
      organizationNames.length
        ? `Minor Orgs: ${organizationNames.join(', ')}`
        : 'Minor Orgs: none assigned',
    )
  }

  return [
    `You can edit: ${assignedScopes.length ? assignedScopes.join(', ') : 'no categories'}.`,
    `Financial items: ${permissions.can_edit_financial === true ? 'yes' : 'no'}.`,
    `Requirements: ${permissions.can_edit_requirements === true ? 'yes' : 'no'}.`,
  ]
}

export function canDeleteItem(profile: Profile | null): boolean {
  return profile?.role === 'mayor'
}

export function validatePermissions(value: unknown): value is OfficerPermissions {
  if (!value || typeof value !== 'object') return false
  const permissions = value as Record<string, unknown>
  if (
    !Array.isArray(permissions.categories) ||
    !Array.isArray(permissions.orgs) ||
    typeof permissions.can_edit_financial !== 'boolean' ||
    typeof permissions.can_edit_requirements !== 'boolean'
  ) {
    return false
  }
  return (
    permissions.categories.every((category) =>
      category === 'student_council' ||
      category === 'minor_org' ||
      category === 'class',
    ) &&
    permissions.orgs.every((organizationId) => typeof organizationId === 'string')
  )
}

export function summarizePermissions(
  permissions: OfficerPermissions,
  organizations: Organization[],
): string {
  const categoryLabels: Record<ClearanceCategory, string> = {
    student_council: 'Student Council',
    minor_org: 'Minor Orgs',
    class: 'Class',
  }
  const scopes = permissions.categories
    .filter((category) => category !== 'minor_org')
    .map((category) => categoryLabels[category])

  if (permissions.categories.includes('minor_org')) {
    const names = organizations
      .filter((organization) => permissions.orgs.includes(organization.id))
      .map((organization) => organization.name)
    scopes.push(names.length ? `Minor Orgs: ${names.join(', ')}` : 'Minor Orgs: none assigned')
  }

  const edits = [
    permissions.can_edit_financial ? 'fees and penalties' : null,
    permissions.can_edit_requirements ? 'requirements' : null,
  ].filter(Boolean)
  return `Can edit ${scopes.join(', ') || 'no categories'}; ${edits.join(' and ') || 'no item types'}`
}
