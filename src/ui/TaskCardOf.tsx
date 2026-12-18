import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { type TaskSummary } from '@/application/ports/TaskReader'
import { type TaskLink } from '@/domain/task'
import { TaskCard } from '@/ds/TaskCard/TaskCard'
import { type TaskFieldMenu } from '@/ds/TaskCard/TaskField'

import { useChatApp } from './chatAppContext'
import { formatDueDate } from './format'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useTaskEdits } from './useTaskEdits'

const STALE_MS = 60_000

const NO_SECTION = ''

export function TaskCardOf({ link }: { link: TaskLink }): ReactElement | null {
  const { app, accountKey } = useChatApp()
  const { t, lang } = useI18n()
  const { boardId, key } = link
  const edits = useTaskEdits(link)
  const { data: task } = useQuery({
    queryKey: chatKeys.task(accountKey, boardId, key),
    queryFn: async () =>
      (await app.taskReader?.readTask({ boardId, key })) ?? null,
    staleTime: STALE_MS,
    retry: false
  })
  if (!task) return null
  const canEdit = task.canEdit && app.taskEditor !== null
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
      estimate={
        task.estimate === null
          ? null
          : t('task.estimate', { smart_count: task.estimate })
      }
      labels={{
        open: t('task.openLink'),
        section: t('task.section'),
        assignees: t('task.assignees'),
        noSection: t('task.noSection'),
        nobody: t('task.nobody')
      }}
      sectionMenu={
        canEdit && task.canMove ? sectionMenu(task, edits, t) : undefined
      }
      assigneesMenu={canEdit ? assigneesMenu(task, edits, t) : undefined}
    />
  )
}

type Edits = ReturnType<typeof useTaskEdits>
type Translate = ReturnType<typeof useI18n>['t']

function sectionMenu(
  task: TaskSummary,
  edits: Edits,
  t: Translate
): TaskFieldMenu {
  const { options } = edits
  return {
    title: t('task.section'),
    isMultiple: false,
    loadingLabel: t('common.loading'),
    choices: options
      ? [
          {
            id: NO_SECTION,
            label: t('task.noSection'),
            isChecked: task.sectionId === null
          },
          ...options.sections.map(({ id, name }) => ({
            id,
            label: name,
            isChecked: id === task.sectionId
          }))
        ]
      : null,
    onOpen: edits.loadOptions,
    onPick: id => {
      void edits.changeSection(id === NO_SECTION ? null : id)
    }
  }
}

function assigneesMenu(
  task: TaskSummary,
  edits: Edits,
  t: Translate
): TaskFieldMenu {
  const { options } = edits
  return {
    title: t('task.assignees'),
    isMultiple: true,
    loadingLabel: t('common.loading'),
    choices:
      options?.members.map(({ userId, displayName }) => ({
        id: userId,
        label: displayName,
        isChecked: task.assignees.some(who => who.userId === userId)
      })) ?? null,
    onOpen: edits.loadOptions,
    onPick: id => {
      void edits.toggleAssignee(id)
    }
  }
}
