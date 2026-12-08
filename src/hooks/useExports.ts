import { supabase } from '../lib/supabaseClient'
import { downloadCsv, timestampedName, toCsv } from '../utils/csvExport'
import { calculateStudentStatus } from '../utils/status'
import type { ClearanceItem, Organization, Student } from '../types/database'
import { amountRemaining } from '../utils/payments'

const PAGE_SIZE = 1000

async function fetchPaged<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const all: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const page = data ?? []
    all.push(...page)
    if (page.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }
  return all
}

export function useExports() {
  async function loadStudentsAndItems() {
    const [students, items] = await Promise.all([
      fetchPaged<Student>((from, to) =>
        supabase
          .from('students')
          .select('id, student_number, full_name, last_name, first_name, student_type, is_active, created_at')
          .eq('is_active', true)
          .order('full_name', { ascending: true })
          .range(from, to),
      ),
      fetchPaged<ClearanceItem>((from, to) =>
        supabase
          .from('clearance_items')
          .select('*')
          .order('created_at', { ascending: true })
          .range(from, to),
      ),
    ])
    return { students, items }
  }

  async function exportClearedMasterlist(): Promise<number> {
    const { students, items } = await loadStudentsAndItems()
    const today = new Date()
    const clearedAsOf = [
      today.getFullYear(),
      String(today.getMonth() + 1).padStart(2, '0'),
      String(today.getDate()).padStart(2, '0'),
    ].join('-')
    const rows = students
      .filter((student) => calculateStudentStatus(
        items.filter((item) => item.student_id === student.id && !item.is_settled).length,
      ) === 'Cleared')
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .map((student) => [
        student.student_number,
        student.full_name,
        'Cleared',
        clearedAsOf,
      ])
    downloadCsv(timestampedName('cleared-masterlist'), toCsv(
      ['student_number', 'full_name', 'status', 'cleared_as_of'],
      rows,
    ))
    return rows.length
  }

  async function exportFullStatusReport(): Promise<number> {
    const { students, items } = await loadStudentsAndItems()
    const rows = students
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .map((student) => {
        const studentItems = items.filter((item) => item.student_id === student.id)
        const remaining = studentItems.filter((item) => !item.is_settled).length
        const unsettledFees = studentItems
          .filter((item) => !item.is_settled && item.item_type === 'fee')
          .reduce((sum, item) => sum + amountRemaining(item), 0)
        const unsettledPenalties = studentItems
          .filter((item) => !item.is_settled && item.item_type === 'penalty')
          .reduce((sum, item) => sum + amountRemaining(item), 0)
        return [
          student.student_number,
          student.full_name,
          calculateStudentStatus(remaining),
          remaining,
          unsettledFees,
          unsettledPenalties,
          unsettledFees + unsettledPenalties,
        ]
      })
    downloadCsv(timestampedName('full-status-report'), toCsv(
      ['student_number', 'full_name', 'status', 'items_remaining', 'total_fees_due', 'total_penalties_due', 'total_balance_due'],
      rows,
    ))
    return rows.length
  }

  async function exportLackingsDetail(): Promise<number> {
    const [students, items, organizations] = await Promise.all([
      fetchPaged<Student>((from, to) =>
        supabase.from('students').select('id, student_number, full_name, last_name, first_name, student_type, is_active, created_at').eq('is_active', true).order('full_name').range(from, to),
      ),
      fetchPaged<ClearanceItem>((from, to) =>
        supabase.from('clearance_items').select('*').eq('is_settled', false).range(from, to),
      ),
      fetchPaged<Organization>((from, to) =>
        supabase.from('organizations').select('id, name, created_at').range(from, to),
      ),
    ])
    const studentById = new Map(students.map((student) => [student.id, student]))
    const orgById = new Map(organizations.map((org) => [org.id, org]))
    const rows = items
      .sort((a, b) => (studentById.get(a.student_id)?.full_name ?? '').localeCompare(studentById.get(b.student_id)?.full_name ?? ''))
      .map((item) => {
        const student = studentById.get(item.student_id)
        return [
          student?.student_number ?? '',
          student?.full_name ?? '',
          item.category,
          item.category === 'minor_org' ? (item.org_id ? orgById.get(item.org_id)?.name ?? '' : '') : '',
          item.item_type,
          item.title,
          item.description ?? '',
          item.amount,
          item.amount_paid ?? 0,
          amountRemaining(item),
        ]
      })
    downloadCsv(timestampedName('lackings-detail'), toCsv(
      ['student_number', 'full_name', 'category', 'organization', 'item_type', 'title', 'description', 'amount', 'amount_paid', 'balance'],
      rows,
    ))
    return rows.length
  }

  async function exportAllItems(): Promise<number> {
    const [students, items, organizations] = await Promise.all([
      fetchPaged<Student>((from, to) =>
        supabase.from('students').select('id, student_number, full_name, last_name, first_name, student_type, is_active, created_at').eq('is_active', true).range(from, to),
      ),
      fetchPaged<ClearanceItem>((from, to) =>
        supabase.from('clearance_items').select('*').range(from, to),
      ),
      fetchPaged<Organization>((from, to) =>
        supabase.from('organizations').select('id, name, created_at').range(from, to),
      ),
    ])
    const studentById = new Map(students.map((student) => [student.id, student]))
    const orgById = new Map(organizations.map((org) => [org.id, org]))
    const rows = items.map((item) => [
      studentById.get(item.student_id)?.student_number ?? '',
      item.category,
      item.category === 'minor_org' ? (item.org_id ? orgById.get(item.org_id)?.name ?? '' : '') : '',
      item.item_type,
      item.title,
      item.description ?? '',
      item.amount,
      item.is_settled ? 'yes' : 'no',
      item.amount_paid ?? 0,
      item.status,
    ])
    downloadCsv(timestampedName('all-items'), toCsv(
      ['student_number', 'category', 'organization', 'item_type', 'title', 'description', 'amount', 'is_settled', 'amount_paid', 'status'],
      rows,
    ))
    return rows.length
  }

  return {
    exportClearedMasterlist,
    exportFullStatusReport,
    exportLackingsDetail,
    exportAllItems,
  }
}
