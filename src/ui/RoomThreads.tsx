import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { ThreadRow } from '@/ds/ThreadRow/ThreadRow'

import { useChatApp } from './chatAppContext'
import { roomThreadsQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The threads the user takes part in, under their room in the list, as
 * Discord shows the threads one joined. ponytail: only the threads this
 * device has synced (a room never opened may show none); the `/threads`
 * API of the server if users miss some.
 */
export function RoomThreads({
  roomId,
  lastAt,
  isRoomOpen
}: {
  roomId: string
  /** Where the room sits in its spaces (`lastAt` of `RoomRow`). */
  lastAt: readonly boolean[]
  /** The room is the one on screen: its open thread is selected. */
  isRoomOpen: boolean
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { data: threads = [] } = useQuery(
    roomThreadsQuery(app, accountKey, roomId)
  )
  const joined = threads.filter(thread => thread.isParticipating)
  if (joined.length === 0) return null
  const openThreadId = isRoomOpen ? searchParams.get('thread') : null

  return (
    <>
      {joined.map((thread, index) => (
        <ThreadRow
          key={thread.threadId}
          data-testid="thread-row"
          title={thread.title || t('chat.thread')}
          lastAt={lastAt}
          isLast={index === joined.length - 1}
          isSelected={thread.threadId === openThreadId}
          resolvedLabel={
            thread.isResolved ? t('chat.threadResolved') : undefined
          }
          unread={{
            count: thread.unread.unreadCount,
            hasMention: thread.unread.mentionCount > 0,
            label: t('rooms.unread', {
              smart_count: thread.unread.unreadCount
            })
          }}
          onOpen={() => {
            app.trackThreadOpened(roomId, 'pointer')
            void navigate(
              `/rooms/${encodeURIComponent(roomId)}?thread=${encodeURIComponent(thread.threadId)}`
            )
          }}
        />
      ))}
    </>
  )
}
