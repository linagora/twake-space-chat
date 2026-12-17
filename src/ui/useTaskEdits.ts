import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { type UiActionEvent } from '@/application/analytics/events'
import { type TaskOptions } from '@/application/ports/TaskEditor'
import { type TaskSummary } from '@/application/ports/TaskReader'
import { type TaskLink } from '@/domain/task'

import { useChatApp } from './chatAppContext'
import { chatKeys, taskOptionsQuery } from './queries'
import { showToast } from './toasts'
import { useI18n } from './useI18n'

const saves = new Map<string, { last: Promise<void>; known: TaskSummary }>()

export function useTaskEdits(link: TaskLink): {
  options: TaskOptions | undefined
  loadOptions: () => Promise<unknown>
  changeSection: (sectionId: string | null) => Promise<void>
  toggleAssignee: (userId: string) => Promise<void>
} {
  const { app, accountKey } = useChatApp()
  const { t } = useI18n()
  const queryClient = useQueryClient()
  const { boardId, key } = link
  const taskKey = chatKeys.task(accountKey, boardId, key)
  const line = taskKey.join('/')
  const optionsQuery = taskOptionsQuery(app, accountKey, boardId)
  const [options, setOptions] = useState<TaskOptions>()

  const toast = (message: string): void => {
    showToast({ message, isError: true, testId: 'task-card-notice' })
  }

  const reread = async (): Promise<TaskSummary | null> => {
    const fresh = await Promise.resolve(
      app.taskReader?.readTask({ boardId, key })
    ).catch(() => null)
    if (fresh && !saves.has(line)) queryClient.setQueryData(taskKey, fresh)
    return fresh ?? null
  }

  const loadOptions = async (): Promise<void> => {
    setOptions(undefined)
    try {
      const [loaded, task] = await Promise.all([
        queryClient.query(optionsQuery),
        reread()
      ])
      if (!task) throw new Error('Task not readable')
      setOptions(loaded)
    } catch (error) {
      toast(t('task.optionsFailed'))
      throw error
    }
  }

  const change = async (
    patchOf: (task: TaskSummary) => Partial<TaskSummary>,
    send: (taskId: string, next: TaskSummary) => Promise<void>,
    event: (next: TaskSummary) => UiActionEvent
  ): Promise<void> => {
    await queryClient.cancelQueries({ queryKey: taskKey })
    const before = queryClient.getQueryData<TaskSummary | null>(taskKey)
    if (!before?.id) return
    const { id } = before
    const patch = patchOf(before)
    const next = { ...before, ...patch }
    queryClient.setQueryData(taskKey, next)
    const queue = saves.get(line) ?? {
      last: Promise.resolve(),
      known: before
    }
    const previous = queue.last
    let run: Promise<void> = previous
    run = (async () => {
      await previous
      let isSaved = true
      try {
        await send(id, next)
        queue.known = { ...queue.known, ...patch }
        app.tracking.trackUiAction(event(next))
      } catch {
        isSaved = false
        toast(t('task.saveFailed'))
      }
      if (queue.last !== run) return
      saves.delete(line)
      if (!isSaved) queryClient.setQueryData(taskKey, queue.known)
      await reread()
    })()
    queue.last = run
    saves.set(line, queue)
  }

  const changeSection = (sectionId: string | null): Promise<void> => {
    const name = options?.sections.find(s => s.id === sectionId)?.name ?? null
    return change(
      () => ({ sectionId, status: name }),
      taskId =>
        app.taskEditor?.moveTask({ boardId, taskId, sectionId }) ??
        Promise.reject(new Error('No editor of Twake Tasks')),
      () => ({ name: 'task_card_section_changed' })
    )
  }

  const toggleAssignee = (userId: string): Promise<void> => {
    const member = options?.members.find(m => m.userId === userId)
    if (!member) return Promise.resolve()
    return change(
      task => ({
        assignees: task.assignees.some(who => who.userId === userId)
          ? task.assignees.filter(who => who.userId !== userId)
          : [...task.assignees, member]
      }),
      (taskId, next) =>
        app.taskEditor?.setAssignees({
          boardId,
          taskId,
          userIds: next.assignees.flatMap(who => who.userId ?? [])
        }) ?? Promise.reject(new Error('No editor of Twake Tasks')),
      next => ({
        name: 'task_card_assignees_changed',
        count: next.assignees.length
      })
    )
  }

  return { options, loadOptions, changeSection, toggleAssignee }
}
