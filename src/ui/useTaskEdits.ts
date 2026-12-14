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

/**
 * The changes of each task still waiting for Tasks, by account, board and
 * task key: `last` is the save of the newest one (a change waits for the
 * one before it, so that Tasks hears them in the order they were made,
 * whichever card of the task made them), `known` what Tasks is known to have
 * while they wait: what it said when the first of them was made, then what
 * it accepted.
 */
const saves = new Map<string, { last: Promise<void>; known: TaskSummary }>()

/**
 * What a card does to a task of Twake Tasks: loads the choices of its
 * board, changes its section, ticks or unticks an assignee.
 *
 * How it works: a change is shown at once, written in the TanStack cache of
 * the task (so that every card of the task shows it) after the read in
 * flight, if any, was cancelled, as `useDriveSaves` does. It is then saved
 * in order with the others of the task. When Tasks refuses, an error toast
 * says so, and once no change of the task is waiting the value Tasks is known
 * to have is put back at once (a newer change keeps its value on screen
 * meanwhile). Then, after a refusal as after a success, the task is read
 * again and what Tasks says wins, whole (a recurring task completed stays
 * open with its next date); a read that fails or says nothing changes
 * nothing, and one that comes back after a newer change is dropped.
 * Opening a menu reads the task again too, with the choices: PUT assignees
 * replaces the whole list, so a stale card would remove someone a colleague
 * just added.
 *
 * Used by: TaskCardOf.
 */
export function useTaskEdits(link: TaskLink): {
  /** The choices of the board, once loaded with a fresh read of the task. */
  options: TaskOptions | undefined
  /** Loads them; rejects, with a toast, if they or the task cannot be read. */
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

  /** Reads the task and shows it, unless a change of it is waiting. */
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

  /** Shows `patchOf(task)` at once and saves it with `send`. */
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
    // `run` is read inside its own body, after the first await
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
      // A newer change is waiting: it settles the task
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
