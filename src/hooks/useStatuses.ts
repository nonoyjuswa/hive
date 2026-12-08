import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import type { ClearanceStatus } from '../types/database'

export function useStatuses(taskId?: string) {
  const [statuses, setStatuses] = useState<ClearanceStatus[]>([])
  const [enabledOptionalIds, setEnabledOptionalIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [loadedTaskId, setLoadedTaskId] = useState(taskId)

  const loadData = useCallback(async () => {
    const [statusResult, enabledResult] = await Promise.all([
      supabase.from('statuses').select('*').eq('is_active', true).order('sort'),
      taskId
        ? supabase.from('task_statuses').select('status_id').eq('task_id', taskId)
        : Promise.resolve({ data: [], error: null }),
    ])
    if (statusResult.error || enabledResult.error) {
      const caught = statusResult.error ?? enabledResult.error
      console.error('Unable to load clearance statuses:', caught)
      setError('Unable to load statuses. Check your connection and permissions, then try again.')
    } else {
      setStatuses((statusResult.data ?? []) as ClearanceStatus[])
      setEnabledOptionalIds((enabledResult.data ?? []).map((row) => row.status_id))
    }
    setLoading(false)
    setLoadedTaskId(taskId)
  }, [taskId])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    await loadData()
  }, [loadData])

  useEffect(() => { void loadData() }, [loadData])

  const allowedStatuses = useMemo(
    () => statuses.filter((status) =>
      status.scope === 'core' ||
      (status.scope === 'task' && status.task_id === taskId) ||
      (status.scope === 'optional' && enabledOptionalIds.includes(status.id)),
    ),
    [enabledOptionalIds, statuses, taskId],
  )

  async function enableTaskStatus(statusId: string): Promise<string | null> {
    const { error: rpcError } = await supabase.rpc('enable_task_status', {
      p_task_id: taskId,
      p_status_id: statusId,
    })
    if (rpcError) {
      console.error('Unable to enable task status:', rpcError)
      return 'That optional status could not be enabled.'
    }
    await load()
    return null
  }

  async function disableTaskStatus(statusId: string): Promise<string | null> {
    const { error: rpcError } = await supabase.rpc('disable_task_status', {
      p_task_id: taskId,
      p_status_id: statusId,
    })
    if (rpcError) {
      console.error('Unable to disable task status:', rpcError)
      return rpcError.message.includes('used by an assignment')
        ? 'This status is used by an assignment and cannot be disabled.'
        : 'That optional status could not be disabled.'
    }
    await load()
    return null
  }

  async function createTaskStatus(input: {
    name: string
    color: ClearanceStatus['color']
    definition: string
    blocks: boolean
    followUp: boolean
  }): Promise<string | null> {
    const { error: rpcError } = await supabase.rpc('create_task_status', {
      p_task_id: taskId,
      p_name: input.name,
      p_color: input.color,
      p_definition: input.definition,
      p_blocks: input.blocks,
      p_follow_up: input.followUp,
    })
    if (rpcError) {
      console.error('Unable to create task status:', rpcError)
      return 'The task-only status could not be created.'
    }
    await load()
    return null
  }

  async function deleteTaskStatus(statusId: string): Promise<string | null> {
    const { error: rpcError } = await supabase.rpc('delete_task_status', {
      p_status_id: statusId,
    })
    if (rpcError) {
      console.error('Unable to delete task status:', rpcError)
      return rpcError.message.includes('used by an assignment')
        ? 'This status is used by an assignment and cannot be deleted.'
        : 'The task-only status could not be deleted.'
    }
    await load()
    return null
  }

  return {
    statuses,
    allowedStatuses,
    enabledOptionalIds,
    loading: loading || loadedTaskId !== taskId,
    error,
    load,
    enableTaskStatus,
    disableTaskStatus,
    createTaskStatus,
    deleteTaskStatus,
  }
}
