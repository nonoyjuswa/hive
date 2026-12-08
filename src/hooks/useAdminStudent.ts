import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type {
  ClearanceCategory,
  ClearanceItem,
  ItemType,
  Organization,
  Profile,
  Student,
  ItemStatus,
} from '../types/database'
import { canDeleteItem } from '../utils/permissions'

export interface ItemInput {
  category: ClearanceCategory
  org_id: string | null
  item_type: ItemType
  title: string
  description: string
  amount: number
  status: ItemStatus
  note: string
  receipt_ref: string
  paid_on: string
  receipt_amount: number
  legacy: boolean
}

export interface ItemUpdate {
  title: string
  description: string
  amount: number
  status: ItemStatus
  note: string
  receipt_ref: string
  paid_on: string
  receipt_amount: number
  legacy: boolean
}

export interface MutationResult {
  ok: boolean
  error: string | null
}

interface StudentRequest {
  studentId: string
  requestNumber: number
  student: Student | null
  items: ClearanceItem[]
  organizations: Organization[]
  error: string | null
}

const EMPTY_REQUEST_MESSAGE =
  'Not allowed or item no longer exists. Refresh and try again.'

function friendlyMutationError(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '42501'
  ) {
    return 'Not allowed to make that change.'
  }
  return 'The change could not be saved. Check your connection and try again.'
}

export function useAdminStudent(
  studentId: string | undefined,
  profile: Profile | null,
) {
  const [requestNumber, setRequestNumber] = useState(0)
  const [request, setRequest] = useState<StudentRequest | null>(null)
  const [pendingItemIds, setPendingItemIds] = useState<Set<string>>(new Set())

  const refetch = useCallback(() => {
    setRequestNumber((number) => number + 1)
  }, [])

  useEffect(() => {
    if (!studentId) return
    const activeStudentId = studentId
    let cancelled = false

    async function loadStudent() {
      try {
        const [studentResult, itemResult, organizationResult] = await Promise.all([
          supabase
            .from('students')
            .select('id, student_number, full_name, last_name, first_name, student_type, is_active, created_at')
            .eq('id', activeStudentId)
            .maybeSingle(),
          supabase
            .from('clearance_items')
            .select('*')
            .eq('student_id', activeStudentId)
            .order('created_at', { ascending: true }),
          supabase
            .from('organizations')
            .select('id, name, created_at')
            .order('name', { ascending: true }),
        ])

        if (studentResult.error) throw studentResult.error
        if (itemResult.error) throw itemResult.error
        if (organizationResult.error) throw organizationResult.error
        if (cancelled) return

        const student = (studentResult.data as Student | null) ?? null
        setRequest({
          studentId: activeStudentId,
          requestNumber,
          student: student?.is_active ? student : null,
          items: (itemResult.data ?? []) as ClearanceItem[],
          organizations: (organizationResult.data ?? []) as Organization[],
          error: student?.is_active
            ? null
            : 'This student was not found or is no longer active.',
        })
      } catch (error) {
        console.error('Unable to load admin student details:', error)
        if (!cancelled) {
          setRequest({
            studentId: activeStudentId,
            requestNumber,
            student: null,
            items: [],
            organizations: [],
            error:
              'Unable to load student details. Check your connection or account permissions and try again.',
          })
        }
      }
    }

    void loadStudent()
    return () => {
      cancelled = true
    }
  }, [studentId, requestNumber])

  const currentRequest =
    request !== null &&
    request.studentId === studentId &&
    request.requestNumber === requestNumber
      ? request
      : null
  const loading = Boolean(studentId && !currentRequest)

  function updateItems(updater: (items: ClearanceItem[]) => ClearanceItem[]) {
    setRequest((current) => {
      if (!current || current.studentId !== studentId) return current
      return { ...current, items: updater(current.items) }
    })
  }

  function setItemPending(itemId: string, isPending: boolean) {
    setPendingItemIds((current) => {
      const next = new Set(current)
      if (isPending) next.add(itemId)
      else next.delete(itemId)
      return next
    })
  }

  async function toggleSettled(
    itemId: string,
    nextValue: boolean,
  ): Promise<MutationResult> {
    const previous = currentRequest?.items.find((item) => item.id === itemId)
    if (!previous) return { ok: false, error: EMPTY_REQUEST_MESSAGE }

    updateItems((items) =>
      items.map((item) =>
        item.id === itemId ? { ...item, is_settled: nextValue } : item,
      ),
    )
    setItemPending(itemId, true)

    try {
      const { data, error } = await supabase
        .from('clearance_items')
        .update({ is_settled: nextValue })
        .eq('id', itemId)
        .select('*')

      if (error) throw error
      const updatedItem = (data?.[0] as ClearanceItem | undefined) ?? null
      if (!updatedItem) {
        updateItems((items) =>
          items.map((item) => (item.id === itemId ? previous : item)),
        )
        return { ok: false, error: EMPTY_REQUEST_MESSAGE }
      }

      updateItems((items) =>
        items.map((item) => (item.id === itemId ? updatedItem : item)),
      )
      return { ok: true, error: null }
    } catch (error) {
      console.error('Unable to update clearance status:', error)
      updateItems((items) =>
        items.map((item) => (item.id === itemId ? previous : item)),
      )
      return {
        ok: false,
        error: friendlyMutationError(error),
      }
    } finally {
      setItemPending(itemId, false)
    }
  }

  async function setStatus(
    itemId: string,
    status: ItemStatus,
    details: {
      note: string
      receipt_ref: string
      paid_on: string
      receipt_amount: number
      legacy: boolean
    },
  ): Promise<MutationResult> {
    const previous = currentRequest?.items.find((item) => item.id === itemId)
    if (!previous) return { ok: false, error: EMPTY_REQUEST_MESSAGE }

    if (status === 'exempt' && !details.note.trim()) {
      return { ok: false, error: 'Exempt items require a note.' }
    }
    if (
      previous.item_type !== 'requirement' &&
      status === 'complete' &&
      !details.legacy &&
      (!details.receipt_ref.trim() || !details.paid_on || details.receipt_amount < 0)
    ) {
      return { ok: false, error: 'Paid fees and penalties require a receipt reference, date, and amount.' }
    }

    const optimistic: ClearanceItem = {
      ...previous,
      status,
      is_settled: status === 'complete' || status === 'exempt',
      note: details.note.trim() || null,
      receipt_ref: details.receipt_ref.trim() || null,
      paid_on: details.paid_on || null,
      receipt_amount: previous.item_type === 'requirement' ? null : details.receipt_amount,
      source: details.legacy ? 'legacy' : previous.source,
    }
    updateItems((items) => items.map((item) => item.id === itemId ? optimistic : item))
    setItemPending(itemId, true)

    try {
      const update: Record<string, unknown> = {
        status,
        is_settled: status === 'complete' || status === 'exempt',
        note: details.note.trim() || null,
        receipt_ref: details.receipt_ref.trim() || null,
        paid_on: details.paid_on || null,
      }
      if (previous.item_type !== 'requirement') {
        update.receipt_amount = details.receipt_amount
      }
      if (details.legacy) update.source = 'legacy'
      if (status === 'complete' && previous.item_type !== 'requirement') {
        if (profile?.role === 'mayor' || profile?.permissions.can_edit_financial) {
          update.verified_by = profile.id
          update.verified_at = new Date().toISOString()
        }
      }

      const { data, error } = await supabase
        .from('clearance_items')
        .update(update)
        .eq('id', itemId)
        .select('*')
        .maybeSingle()
      if (error) throw error
      if (!data) {
        updateItems((items) => items.map((item) => item.id === itemId ? previous : item))
        return { ok: false, error: EMPTY_REQUEST_MESSAGE }
      }
      updateItems((items) => items.map((item) => item.id === itemId ? data as ClearanceItem : item))
      return { ok: true, error: null }
    } catch (error) {
      console.error('Unable to update clearance item status:', error)
      updateItems((items) => items.map((item) => item.id === itemId ? previous : item))
      return { ok: false, error: friendlyMutationError(error) }
    } finally {
      setItemPending(itemId, false)
    }
  }

  async function addItem(input: ItemInput): Promise<MutationResult> {
    if (!studentId) return { ok: false, error: 'Select a student first.' }
    try {
      const { data, error } = await supabase
        .from('clearance_items')
        .insert({
          student_id: studentId,
          category: input.category,
          org_id: input.category === 'minor_org' ? input.org_id : null,
          item_type: input.item_type,
          title: input.title.trim(),
          description: input.description.trim() || null,
          amount: input.item_type === 'requirement' ? 0 : input.amount,
          status: input.status,
          is_settled: input.status === 'complete' || input.status === 'exempt',
          note: input.note.trim() || null,
          receipt_ref: input.receipt_ref.trim() || null,
          paid_on: input.paid_on || null,
          receipt_amount: input.item_type === 'requirement' ? null : input.receipt_amount,
          source: input.legacy ? 'legacy' : 'new',
        })
        .select('*')
        .maybeSingle()

      if (error) throw error
      if (!data) return { ok: false, error: EMPTY_REQUEST_MESSAGE }
      updateItems((items) => [...items, data as ClearanceItem])
      return { ok: true, error: null }
    } catch (error) {
      console.error('Unable to add clearance item:', error)
      return {
        ok: false,
        error: friendlyMutationError(error),
      }
    }
  }

  async function updateItem(
    itemId: string,
    input: ItemUpdate,
  ): Promise<MutationResult> {
    const previous = currentRequest?.items.find((item) => item.id === itemId)
    if (!previous) return { ok: false, error: EMPTY_REQUEST_MESSAGE }

    try {
      const { data, error } = await supabase
        .from('clearance_items')
        .update({
          title: input.title.trim(),
          description: input.description.trim() || null,
          amount: previous.item_type === 'requirement' ? 0 : input.amount,
          status: input.status,
          is_settled: input.status === 'complete' || input.status === 'exempt',
          note: input.note.trim() || null,
          receipt_ref: input.receipt_ref.trim() || null,
          paid_on: input.paid_on || null,
          receipt_amount: previous.item_type === 'requirement' ? null : input.receipt_amount,
        })
        .eq('id', itemId)
        .select('*')
        .maybeSingle()

      if (error) throw error
      if (!data) return { ok: false, error: EMPTY_REQUEST_MESSAGE }
      updateItems((items) =>
        items.map((item) =>
          item.id === itemId ? (data as ClearanceItem) : item,
        ),
      )
      return { ok: true, error: null }
    } catch (error) {
      console.error('Unable to edit clearance item:', error)
      return {
        ok: false,
        error: friendlyMutationError(error),
      }
    }
  }

  async function deleteItem(itemId: string): Promise<MutationResult> {
    if (!canDeleteItem(profile)) {
      return { ok: false, error: 'Only the Mayor can delete items.' }
    }
    try {
      const { data, error } = await supabase
        .from('clearance_items')
        .delete()
        .eq('id', itemId)
        .select('id')
        .maybeSingle()

      if (error) throw error
      if (!data) return { ok: false, error: EMPTY_REQUEST_MESSAGE }
      updateItems((items) => items.filter((item) => item.id !== itemId))
      return { ok: true, error: null }
    } catch (error) {
      console.error('Unable to delete clearance item:', error)
      return {
        ok: false,
        error: friendlyMutationError(error),
      }
    }
  }

  return {
    student: currentRequest?.student ?? null,
    items: currentRequest?.items ?? [],
    organizations: currentRequest?.organizations ?? [],
    loading,
    error: currentRequest?.error ?? null,
    refetch,
    toggleSettled,
    setStatus,
    addItem,
    updateItem,
    deleteItem,
    pendingItemIds,
  }
}
