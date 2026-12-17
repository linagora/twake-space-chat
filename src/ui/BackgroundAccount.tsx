import { type ReactElement } from 'react'
import { MemoryRouter } from 'react-router'

import { useSession } from '@/app/session'

import { LiveUpdates } from './LiveUpdates'
import { NotificationsWatcher } from './NotificationsWatcher'
import { IncomingCallBanner } from './calls/IncomingCallBanner'
import { useChatApp } from './chatAppContext'

export function BackgroundAccount(): ReactElement {
  const { userId } = useChatApp()
  const { switchAccount } = useSession()
  const openRoom = (roomId: string): void => {
    switchAccount(userId, `/rooms/${encodeURIComponent(roomId)}`)
  }
  return (
    <MemoryRouter>
      <LiveUpdates />
      <NotificationsWatcher onOpenRoom={openRoom} />
      <IncomingCallBanner onAnswer={openRoom} />
    </MemoryRouter>
  )
}
