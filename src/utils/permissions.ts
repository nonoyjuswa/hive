import type {
  ClearanceCategory,
  ItemType,
  Organization,
  Profile,
} from '../types/database'

export interface ItemPermissionScope {
  category: ClearanceCategory
  org_id: string | null
  item_type: ItemType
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

  if (item.item_type === 'requirement') {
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
