import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceCategory, ClearanceTask, ItemStatus, ItemType, TaskLink } from '../types/database'

export interface TaskSummary extends ClearanceTask {
  counts: Record<string, number>
}

const PAGE_SIZE = 1000

async function loadAll<T>(
  readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await readPage(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}

export function useTasks() {
  const [tasks, setTasks] = useState<TaskSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      const [taskRows, assignmentRows] = await Promise.all([
        loadAll<ClearanceTask>((from, to) =>
          supabase.from('tasks').select('*').order('category').order('title').range(from, to),
        ),
        loadAll<{ task_id: string; status: ItemStatus }>((from, to) =>
          supabase.from('clearance_items').select('task_id,status').range(from, to),
        ),
      ])
      const counts = new Map<string, Record<string, number>>()
      for (const assignment of assignmentRows) {
        const byStatus = counts.get(assignment.task_id) ?? {}
        byStatus[assignment.status] = (byStatus[assignment.status] ?? 0) + 1
        counts.set(assignment.task_id, byStatus)
      }
      setTasks(taskRows.map((task) => ({
        ...task,
        counts: counts.get(task.id) ?? {},
      })))
      setError(null)
    } catch (caught) {
      console.error('Unable to load tasks:', caught)
      setError('Unable to load tasks. Check your connection and account permissions, then try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    await loadData()
  }, [loadData])

  useEffect(() => { void loadData() }, [loadData])

  async function createTask(input: {
    category: ClearanceCategory
    orgId: string | null
    typeTag: ItemType
    title: string
    description: string
    amount: number | null
    dueDate: string | null
    links: TaskLink[]
    appliesTo: ClearanceTask['applies_to']
    studentIds: string[]
  }): Promise<{ error: string | null; assigned: number }> {
    const { data, error: rpcError } = await supabase.rpc('create_task', {
      p_category: input.category,
      p_org_id: input.category === 'minor_org' ? input.orgId : null,
      p_type_tag: input.typeTag,
      p_title: input.title,
      p_description: input.description || null,
      p_amount: input.amount,
      p_due_date: input.dueDate,
      p_links: input.links,
      p_applies_to: input.appliesTo,
      p_student_ids: input.studentIds,
    })
    if (rpcError) {
      console.error('Unable to create task:', rpcError)
      return { error: 'The task could not be created. Check its fields and try again.', assigned: 0 }
    }
    await load()
    return { error: null, assigned: Number(data?.assigned ?? 0) }
  }

  async function updateTask(taskId: string, input: {
    title: string
    description: string
    amount: number | null
    dueDate: string | null
    links: TaskLink[]
  }): Promise<{ error: string | null; assigned: number }> {
    const { data, error: rpcError } = await supabase.rpc('update_task', {
      p_task_id: taskId,
      p_title: input.title,
      p_description: input.description || null,
      p_amount: input.amount,
      p_due_date: input.dueDate,
      p_links: input.links,
    })
    if (rpcError) {
      console.error('Unable to update task:', rpcError)
      return { error: 'The task could not be updated. Check its fields and try again.', assigned: 0 }
    }
    await load()
    return { error: null, assigned: Number(data?.assigned ?? 0) }
  }

  async function deleteTask(taskId: string): Promise<string | null> {
    const { error: rpcError } = await supabase.rpc('delete_task', { p_task_id: taskId })
    if (rpcError) {
      console.error('Unable to delete task:', rpcError)
      return 'The task could not be deleted.'
    }
    await load()
    return null
  }

  return { tasks, loading, error, load, createTask, updateTask, deleteTask }
}
