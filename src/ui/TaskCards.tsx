import { type ReactElement } from 'react'

import { taskLinksOf } from '@/domain/task'

import { useChatApp } from './chatAppContext'
import { TaskCardOf } from './lazyPanels'

/**
 * The cards of the tasks of Twake Tasks a text links to, under the text, three
 * at most. Nothing without the address of Tasks or without a Twake SSO. An
 * encrypted room shows them too: the link is for the reader's browser and
 * Tasks alone, the homeserver is asked nothing (D211).
 *
 * Used by: MessageItem.
 */
export function TaskCards({ text }: { text: string }): ReactElement | null {
  const { app, twakeTasksUrl } = useChatApp()
  if (!app.taskReader) return null
  return (
    <>
      {taskLinksOf(text, twakeTasksUrl ?? '').map(link => (
        <TaskCardOf key={`${link.boardId}/${link.key}`} link={link} />
      ))}
    </>
  )
}
