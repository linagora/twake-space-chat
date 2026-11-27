import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState, type ReactElement } from 'react'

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

import { RefusedTabNotice } from './RefusedTabNotice'
import { type TaskEnd } from './TaskDialog'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { openTab, signInThenOpen } from './intentTab'
import { TaskDialog } from './lazyPanels'
import { roomListQuery } from './queries'
import { showToast } from './toasts'
import { type Translate, useI18n } from './useI18n'

/** « Create a task » in the menu of a message, and what it opens. */
export interface CreateTask {
  /**
   * The item of that message; undefined without Twake Tasks, and on a
   * message with nothing to read or not on the server (its link would not
   * open it). Same identity while nothing it reads changes.
   */
  actionFor: (message: Message) => ((event: MouseEvent) => void) | undefined
  /** The form of Tasks, open, and the link to it when a tab was refused. */
  dialog: ReactElement | null
}

/**
 * « Create a task » from a message (ToM-Private#13), only with
 * TWAKE_TASKS_URL: the form of Twake Tasks in a dialog (`TaskDialog`), a
 * cozy-stack intent, prefilled with the message and a link back to it.
 * Nothing is sent to the room nor to an assistant; a saved task is confirmed
 * by a toast, with « Open task » when its address is on Twake Tasks. Not
 * signed in to the Twake SSO in this page, the click signs in first, as
 * « Schedule a meeting » does (D672); without the stack of the workplace, when that
 * sign-in fails or when Tasks cannot show its form in Chat, the new task
 * page of Tasks opens in a tab instead, without the prefill. A tab the
 * browser refuses becomes a link.
 *
 * How it works: keeps the draft of the open dialog, built at the click, and
 * tracks the opening and the end, never the content of the message.
 *
 * Used by: useMessageActions (the timeline and the threads).
 */
export function useCreateTask(roomId: string): CreateTask {
  const { t } = useI18n()
  const { app, accountKey, twakeTasksUrl } = useChatApp()
  const queryClient = useQueryClient()
  const [draft, setDraft] = useState<TaskDraft | null>(null)
  const { tabOfTasks, refusedNotice } = useTabOfTasks()
  const actionFor = useCallback(
    (message: Message) => {
      if (!twakeTasksUrl || !canBecomeTask(message)) return undefined
      return (event: MouseEvent): void => {
        app.tracking.trackUiAction({
          name: 'task_form_opened',
          input: inputOf(event)
        })
        const rooms = queryClient.getQueryData(
          roomListQuery(app, accountKey).queryKey
        )
        const next = draftOf(
          message,
          roomId,
          rooms?.find(entry => entry.room.id === roomId)?.room.name
        )
        openInChat(
          app.taskCreator,
          () => {
            setDraft(next)
          },
          () => {
            tabOfTasks(twakeTasksUrl)
          }
        )
      }
    },
    [accountKey, app, queryClient, roomId, tabOfTasks, twakeTasksUrl]
  )

  const end = (outcome: TaskEnd = 'cancelled', task?: CreatedTask): void => {
    setDraft(null)
    app.tracking.trackUiAction({ name: 'task_form_closed', outcome })
    if (!twakeTasksUrl) return
    if (task) notifyCreated(t, taskLinkOf(task.url, twakeTasksUrl))
    else if (outcome === 'unavailable') tabOfTasks(twakeTasksUrl)
  }
  return {
    actionFor,
    dialog: (
      <>
        {draft ? <TaskDialog draft={draft} onClose={end} /> : null}
        {refusedNotice}
      </>
    )
  }
}

/**
 * The new task page of Tasks in a tab (`tabOfTasks`, called with
 * TWAKE_TASKS_URL), and the link to it (`refusedNotice`) when the browser
 * refused the tab.
 *
 * How it works: keeps the address of the refused tab until its notice is
 * closed; `tabOfTasks` keeps one identity.
 *
 * Used by: useCreateTask.
 */
function useTabOfTasks(): {
  tabOfTasks: (tasksUrl: string) => void
  refusedNotice: ReactElement | null
} {
  const { t } = useI18n()
  const [refusedTab, setRefusedTab] = useState<string | null>(null)
  const tabOfTasks = useCallback((tasksUrl: string): void => {
    openTab(Promise.resolve(newTaskUrl(tasksUrl)), setRefusedTab)
  }, [])
  return {
    tabOfTasks,
    refusedNotice: refusedTab ? (
      <RefusedTabNotice
        message={t('task.unavailable')}
        openLabel={t('task.openTasks')}
        testId="task-tab-refused"
        linkTestId="task-open-tasks"
        url={refusedTab}
        onClose={() => {
          setRefusedTab(null)
        }}
      />
    ) : null
  }
}

/**
 * « Task created », on the toast host, with « Open task » to `link` in a new
 * tab; the link makes it stay until closed (D636).
 */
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

function canBecomeTask(message: Message): boolean {
  return (
    message.sendStatus === 'sent' && !message.undecryptable && !message.notice
  )
}

/** The draft of a message of the room, named `roomName` or by its id. */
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

/**
 * The form in Chat (`show`), signed in first when needed, the sign-in asked
 * within the click; without it, or refused, the tab of Tasks.
 */
function openInChat(
  creator: TaskCreator | null,
  show: () => void,
  openInTab: () => void
): void {
  if (!creator) openInTab()
  else if (creator.isSignedIn()) show()
  else signInThenOpen(creator, show, openInTab)
}
