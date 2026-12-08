import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceItem, ClearanceStatus, ClearanceTask, Student } from '../types/database'

export interface AssignmentCard extends ClearanceItem {
  student: Pick<Student, 'id' | 'full_name' | 'student_number' | 'last_name' | 'first_name'>
}

const PAGE_SIZE = 1000

export function useTaskBoard(taskId: string | undefined) {
  const [task, setTask] = useState<ClearanceTask | null>(null)
  const [assignments, setAssignments] = useState<AssignmentCard[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    if (!taskId) return
    try {
      const [taskResult, itemResult] = await Promise.all([
        supabase.from('tasks').select('*').eq('id', taskId).maybeSingle(),
        supabase.from('clearance_items').select('*').eq('task_id', taskId).range(0, PAGE_SIZE - 1),
      ])
      if (taskResult.error) throw taskResult.error
      if (itemResult.error) throw itemResult.error
      if (!taskResult.data) {
        setTask(null)
        setAssignments([])
        setError('Task not found.')
        return
      }
      const items = (itemResult.data ?? []) as ClearanceItem[]
      const studentIds = [...new Set(items.map((item) => item.student_id))]
      const studentResult = studentIds.length
        ? await supabase.from('students').select('id,full_name,student_number,last_name,first_name').in('id', studentIds)
        : { data: [], error: null }
      if (studentResult.error) throw studentResult.error
      const students = new Map((studentResult.data ?? []).map((student) => [student.id, student]))
      setTask(taskResult.data as ClearanceTask)
      setAssignments(items.flatMap((item) => {
        const student = students.get(item.student_id)
        return student ? [{ ...item, student } as AssignmentCard] : []
      }))
      setError(null)
    } catch (caught) {
      console.error('Unable to load task assignments:', caught)
      setError('Unable to load task assignments. Check your connection and account permissions, then try again.')
    } finally {
      setLoading(false)
    }
  }, [taskId])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    await loadData()
  }, [loadData])

  useEffect(() => { void loadData() }, [loadData])

  async function moveAssignments(
    ids: string[],
    status: ClearanceStatus,
  ): Promise<string | null> {
    if (!ids.length) return null
    const affected = assignments.filter((assignment) => ids.includes(assignment.id))
    if (status.requires_note && affected.some((assignment) => !assignment.note?.trim())) {
      return 'This status requires a note. Open each assignment to add one before moving it.'
    }
    const previous = assignments
    setAssignments((current) => current.map((assignment) =>
      ids.includes(assignment.id)
        ? {
            ...assignment,
            status: status.key,
            status_id: status.id,
            is_settled: !status.blocks_clearance,
            amount_paid: status.key === 'complete' && Number(assignment.amount) > 0
              ? Number(assignment.amount)
              : assignment.amount_paid,
          }
        : assignment,
    ))
    const { data, error: updateError } = await supabase
      .from('clearance_items')
      .update({ status: status.key })
      .in('id', ids)
      .select('id')
    if (updateError || (data?.length ?? 0) !== ids.length) {
      console.error('Unable to move task assignments:', updateError ?? 'Some rows were not returned by RLS.')
      setAssignments(previous)
      if (!updateError) await load()
      return updateError
        ? 'Some assignments could not be moved. Check your permissions and try again.'
        : 'Some assignments were refused by row-level security; the board has been refreshed.'
    }
    return null
  }

  async function updateAssignment(
    id: string,
    update: Pick<ClearanceItem, 'status' | 'note' | 'link' | 'amount_paid' | 'receipt_ref' | 'paid_on'>,
  ): Promise<string | null> {
    const { data, error: updateError } = await supabase
      .from('clearance_items')
      .update(update)
      .eq('id', id)
      .select('*')
      .maybeSingle()
    if (updateError) {
      console.error('Unable to update assignment:', updateError)
      return updateError.message.includes('requires a note')
        ? 'This status requires a note.'
        : 'The assignment could not be updated.'
    }
    if (!data) return 'Not allowed or assignment no longer exists.'
    setAssignments((current) => current.map((assignment) =>
      assignment.id === id ? { ...assignment, ...data } as AssignmentCard : assignment,
    ))
    return null
  }

  return {
    task,
    assignments,
    loading: Boolean(taskId && !error && (loading || task?.id !== taskId)),
    error: error ?? (!taskId ? 'Task not found.' : null),
    load,
    moveAssignments,
    updateAssignment,
  }
}
