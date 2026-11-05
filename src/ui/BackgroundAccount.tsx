import { type ReactElement } from 'react'
import { MemoryRouter } from 'react-router'

import { useSession } from '@/app/session'

import { LiveUpdates } from './LiveUpdates'
import { NotificationsWatcher, roomPath } from './NotificationsWatcher'
import { IncomingCallBanner } from './calls/IncomingCallBanner'
import { useChatApp } from './chatAppContext'

/**
 * An account of the browser not on screen (D373): it keeps syncing, joins
 * the rooms it is invited to, notifies and rings. A click on its notification
 * or its ring puts it on screen at the room.
 */
export function BackgroundAccount(): ReactElement {
  const { userId } = useChatApp()
  const { switchAccount } = useSession()
  const openRoom = (roomId: string, isAnswer = false): void => {
    switchAccount(userId, roomPath(roomId, isAnswer))
  }
  // ponytail: a router of its own, never shown: the watchers read one
  return (
    <MemoryRouter>
      <LiveUpdates />
      <NotificationsWatcher onOpenRoom={openRoom} />
      <IncomingCallBanner
        onAnswer={roomId => {
          openRoom(roomId)
        }}
      />
    </MemoryRouter>
  )
}
