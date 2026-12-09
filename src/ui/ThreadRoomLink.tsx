import { useQuery } from '@tanstack/react-query'
import type { ReactElement } from 'react'

import { Button } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * The subtitle of a thread window: « Thread in <room> », a link that opens
 * the room at the thread root. Folded, it is plain text: the whole bar
 * restores the window. Without a known room, plain « Thread ».
 *
 * Reads the room name from the room list query with `select`, so that it
 * re-renders only when that name changes.
 *
 * Used by: ThreadPanel (header subtitle).
 */
export function ThreadRoomLink({
  roomId,
  isMinimized,
  onOpenRoom
}: {
  roomId: string
  isMinimized: boolean
  onOpenRoom: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: roomName } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms => rooms.find(entry => entry.room.id === roomId)?.room.name
  })
  if (!roomName) return <>{t('chat.thread')}</>
  const label = t('chat.threadInRoom', { room: roomName })
  if (isMinimized) return <>{label}</>
  return (
    <Button
      size="small"
      color="inherit"
      data-testid="thread-room-link"
      onClick={onOpenRoom}
    >
      {label}
    </Button>
  )
}
