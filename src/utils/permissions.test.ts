import { describe, expect, it } from 'vitest'
import type { Organization, Profile } from '../types/database'
import {
  canDeleteItem,
  canEditItem,
  describePermissions,
  summarizePermissions,
  validatePermissions,
} from './permissions'

const item = {
  category: 'student_council',
  org_id: null,
  item_type: 'fee',
} as const

function profile(
  role: Profile['role'],
  permissions: Profile['permissions'] = {
    categories: [],
    orgs: [],
    can_edit_financial: false,
    can_edit_requirements: false,
  },
): Profile {
  return {
    id: 'profile-id',
    full_name: 'Test User',
    role,
    permissions,
    created_at: '2026-01-01T00:00:00.000Z',
  }
}

describe('canEditItem and canDeleteItem', () => {
  it('lets the Mayor edit all categories, organizations, and item types', () => {
    const mayor = profile('mayor')
    expect(canEditItem(mayor, item)).toBe(true)
    expect(
      canEditItem(mayor, {
        category: 'minor_org',
        org_id: 'any-org',
        item_type: 'requirement',
      }),
    ).toBe(true)
    expect(canDeleteItem(mayor)).toBe(true)
  })

  describe('Phase 3B permission helpers', () => {
    it('validates the complete permissions shape', () => {
      expect(validatePermissions({
        categories: ['student_council', 'minor_org'],
        orgs: ['org-1'],
        can_edit_financial: true,
        can_edit_requirements: false,
      })).toBe(true)
      expect(validatePermissions({
        categories: ['student_council'],
        orgs: [42],
        can_edit_financial: true,
        can_edit_requirements: true,
      })).toBe(false)
    })

    it('summarizes permissions in plain language', () => {
      expect(summarizePermissions({
        categories: ['minor_org', 'class'],
        orgs: ['science-org'],
        can_edit_financial: true,
        can_edit_requirements: false,
      }, [{
        id: 'science-org',
        name: 'Science Society',
        created_at: '2026-01-01',
      }])).toBe('Can edit Class, Minor Orgs: Science Society; fees and penalties')
    })
  })

  it('does not let a Student Council officer edit Class items', () => {
    const officer = profile('officer', {
      categories: ['student_council'],
      orgs: [],
      can_edit_financial: true,
      can_edit_requirements: true,
    })
    expect(
      canEditItem(officer, {
        category: 'class',
        org_id: null,
        item_type: 'fee',
      }),
    ).toBe(false)
  })

  it('denies a minor-org item from an organization outside the officer scope', () => {
    const officer = profile('officer', {
      categories: ['minor_org'],
      orgs: ['allowed-org'],
      can_edit_financial: true,
      can_edit_requirements: true,
    })
    expect(
      canEditItem(officer, {
        category: 'minor_org',
        org_id: 'different-org',
        item_type: 'fee',
      }),
    ).toBe(false)
  })

  it('uses the financial flag for fees and penalties, not requirements', () => {
    const officer = profile('officer', {
      categories: ['student_council'],
      orgs: [],
      can_edit_financial: false,
      can_edit_requirements: true,
    })
    expect(canEditItem(officer, item)).toBe(false)
    expect(
      canEditItem(officer, { ...item, item_type: 'penalty' }),
    ).toBe(false)
    expect(
      canEditItem(officer, { ...item, item_type: 'requirement' }),
    ).toBe(true)
  })

  it('treats a positive-amount other item as financial', () => {
    const officer = profile('officer', {
      categories: ['student_council'],
      orgs: [],
      can_edit_financial: false,
      can_edit_requirements: true,
    })
    expect(canEditItem(officer, {
      category: 'student_council',
      org_id: null,
      item_type: 'other',
      amount: 25,
    })).toBe(false)
    expect(canEditItem(officer, {
      category: 'student_council',
      org_id: null,
      item_type: 'other',
      amount: 0,
    })).toBe(true)
  })

  it('does not grant an officer any permissions from an empty permissions object', () => {
    const officer = profile('officer', {} as Profile['permissions'])
    expect(canEditItem(officer, item)).toBe(false)
    expect(canDeleteItem(officer)).toBe(false)
  })

  it('never lets an officer delete items', () => {
    expect(canDeleteItem(profile('officer'))).toBe(false)
  })

  it('describes the officer category, organization, and item-type scopes', () => {
    const officer = profile('officer', {
      categories: ['student_council', 'minor_org', 'class'],
      orgs: ['science-org'],
      can_edit_financial: true,
      can_edit_requirements: false,
    })
    const organizations: Organization[] = [
      {
        id: 'science-org',
        name: 'Science Society',
        created_at: '2026-01-01T00:00:00.000Z',
      },
    ]

    expect(describePermissions(officer, organizations)).toEqual([
      'You can edit: Student Council, Class, Minor Orgs: Science Society.',
      'Financial items: yes.',
      'Requirements: no.',
    ])
  })
})
