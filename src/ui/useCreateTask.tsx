import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef, useState, type ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { type TaskCreator } from '@/application/ports/TaskCreator'
import { type Message } from '@/domain/message'
import { messageLink } from '@/domain/permalink'
import {
  type CreatedTask,
  newTaskUrl,
  type TaskDraft,
  taskDraftOf,
  taskLinkOf
} from '@/domain/task'
import { capitalisedText } from '@/ds/capitalisedName'

import { showRefusedTab } from './RefusedTabNotice'
import { type TaskEnd } from './TaskDialog'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { openTab, signInThenOpen } from './intentTab'
import { TaskDialog } from './lazyPanels'
import { roomListQuery } from './queries'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

export interface CreateTask {
  actionFor: (message: Message) => ((event: MouseEvent) => void) | undefined
  onNew: ((event: MouseEvent) => void) | undefined
  dialog: ReactElement | null
}

export function useCreateTask(
  roomId: string,
  tell?: (text: string) => void
): CreateTask {
  const { t } = useI18n()
  const { app, accountKey, twakeTasksUrl } = useChatApp()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const tabOfTasks = useTabOfTasks()
  const fromComposer = useRef(false)
  const open = useCallback(
    (event: MouseEvent, draftFor: () => TaskDraft, isNew = false): void => {
      if (!twakeTasksUrl) return
      fromComposer.current = isNew
      app.tracking.trackUiAction({
        name: 'task_form_opened',
        input: inputOf(event)
      })
      const next = draftFor()
      openInChat(
        app.taskCreator,
        () => {
          setDraft(next)
        },
        () => {
          tabOfTasks(twakeTasksUrl)
        }
      )
    },
    [app, tabOfTasks, twakeTasksUrl]
  )
  const actionFor = useCallback(
    (message: Message) => {
      if (!twakeTasksUrl || !canBecomeTask(message)) return undefined
      return (event: MouseEvent): void => {
        open(event, () => {
          return draftOf(
            message,
            roomId,
            roomNameOf(
              queryClient.getQueryData(roomListQuery(app, accountKey).queryKey),
              roomId
            )
          )
        })
      }
    },
    [accountKey, app, open, queryClient, roomId, twakeTasksUrl]
  )
  const onNew = twakeTasksUrl
    ? (event: MouseEvent): void => {
        open(event, () => ({ title: '', description: '' }), true)
      }
    : undefined

  const end = (outcome: TaskEnd = 'cancelled', task?: CreatedTask): void => {
    setDraft(null)
    app.tracking.trackUiAction({ name: 'task_form_closed', outcome })
    if (!twakeTasksUrl) return
    if (task) {
      const link = taskLinkOf(task.url, twakeTasksUrl)
      notifyCreated(t, link)
      tellRoom(task, link, fromComposer.current, tell)
    } else if (outcome === 'unavailable') tabOfTasks(twakeTasksUrl)
  }
  return {
    actionFor,
    onNew,
    dialog: draft ? <TaskDialog draft={draft} onClose={end} /> : null
  }
}

function useTabOfTasks(): (tasksUrl: string) => void {
  const { t } = useI18n()
  return useCallback(
    (tasksUrl: string): void => {
      openTab(Promise.resolve(newTaskUrl(tasksUrl)), url => {
        showRefusedTab({
          message: t('task.unavailable'),
          openLabel: t('task.openTasks'),
          testId: 'task-tab-refused',
          linkTestId: 'task-open-tasks',
          url
        })
      })
    },
    [t]
  )
}

function notifyCreated(t: Translate, link: string | null): void {
  showToast({
    message: t('task.created'),
    testId: 'task-created',
    action:
      link === null
        ? undefined
        : close => (
            <Button
              component="a"
              href={link}
              target="_blank"
              rel="noopener"
              size="small"
              color="inherit"
              data-testid="task-created-open"
              onClick={close}
            >
              {t('task.open')}
            </Button>
          )
  })
}

function tellRoom(
  task: CreatedTask,
  link: string | null,
  fromComposer: boolean,
  tell?: (text: string) => void
): void {
  if (link !== null && fromComposer) tell?.(`${task.title}\n${link}`)
}

function roomNameOf(
  rooms: readonly { room: { id: string; name: string } }[] | undefined,
  roomId: string
): string | undefined {
  return rooms?.find(entry => entry.room.id === roomId)?.room.name
}

function canBecomeTask(message: Message): boolean {
  return (
    message.sendStatus === 'sent' && !message.undecryptable && !message.notice
  )
}

function draftOf(
  message: Message,
  roomId: string,
  roomName = roomId
): TaskDraft {
  return taskDraftOf({
    text: message.text || (message.attachment?.name ?? ''),
    author: capitalisedText(message.senderName),
    roomName,
    link: messageLink(window.location.origin, roomId, message.id)
  })
}

function openInChat(
  creator: TaskCreator | null,
  show: () => void,
  openInTab: () => void
): void {
  if (!creator) openInTab()
  else if (creator.isSignedIn()) show()
  else signInThenOpen(creator, show, openInTab)
}
