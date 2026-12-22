import { useQuery } from '@tanstack/react-query'
import type { ReactElement } from 'react'

import { Link } from '@linagora/twake-mui'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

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
    <Link
      component="button"
      type="button"
      underline="hover"
      color="inherit"
      variant="inherit"
      noWrap
      data-testid="thread-room-link"
      onClick={onOpenRoom}
    >
      {label}
    </Link>
  )
}
