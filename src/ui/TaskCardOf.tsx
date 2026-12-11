import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type TaskLink } from '@/domain/task'
import { TaskCard } from '@/ds/TaskCard/TaskCard'

import { useChatApp } from './chatAppContext'
import { formatDueDate } from './format'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'

/** A task is read when its message is shown; a minute later it is read again. */
const STALE_MS = 60_000

/**
 * The card of one task: read from Twake Tasks by the reader's own browser;
 * nothing while it is read, and nothing when Tasks says nothing of it.
 *
 * How it works: a TanStack query keyed by account, board and key, so two
 * messages that link the same task ask Tasks once. A failure is no card (the
 * reader says null, or rejects): never retried, the link stays a link.
 *
 * Loaded on demand by lazyPanels (a message with a task link); used by: TaskCards.
 */
export function TaskCardOf({ link }: { link: TaskLink }): ReactElement | null {
  const { app, accountKey } = useChatApp()
  const { t, lang } = useI18n()
  const { boardId, key } = link
  const { data: task } = useQuery({
    queryKey: chatKeys.task(accountKey, boardId, key),
    queryFn: () => app.taskReader?.readTask({ boardId, key }) ?? null,
    staleTime: STALE_MS,
    retry: false
  })
  if (!task) return null
  return (
    <TaskCard
      href={link.href}
      taskKey={task.key}
      title={task.title}
      status={task.status}
      done={task.done}
      doneLabel={t('task.done')}
      assignees={task.assignees.map(({ displayName }) => displayName)}
      due={
        task.dueDate
          ? t('task.due', { date: formatDueDate(task.dueDate, lang) })
          : null
      }
    />
  )
}
