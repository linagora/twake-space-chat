import { type ReactElement } from 'react'

import { taskLinksOf } from '@/domain/task'

import { useChatApp } from './chatAppContext'
import { TaskCardOf } from './lazyPanels'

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
