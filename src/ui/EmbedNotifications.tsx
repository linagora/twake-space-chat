import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

import { spaceOfRoom } from '@/domain/room'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

/**
 * Inside Twake Space, the messages that arrive elsewhere: Twake Space shows
 * their notification and a click opens the space of the room (D114). Only
 * while Space is shown: a hidden page leaves them to the push worker, as the
 * two would show twice (two origins, no shared tag).
 */
export function EmbedNotifications(): null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const location = useLocation()
  const pathname = useRef(location.pathname)
  pathname.current = location.pathname
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const roomsRef = useRef(rooms)
  roomsRef.current = rooms

  useEffect(
    () =>
      app.notifications.watchNotifications({
        isRoomOnScreen: roomId =>
          document.visibilityState === 'visible' &&
          document.hasFocus() &&
          pathname.current === `/embed/rooms/${encodeURIComponent(roomId)}`,
        // A hidden frame leaves the notification to the worker, not the sound
        isShownByWorker: () => document.visibilityState !== 'visible',
        // Twake Space opens the space on a click
        onOpen: () => undefined,
        spaceOf: roomId => {
          const entry = roomsRef.current?.find(item => item.room.id === roomId)
          return entry ? spaceOfRoom(entry.room) : undefined
        },
        assistantRequestText: t('notifications.pushAssistantRequest')
      }),
    [app, t]
  )

  return null
}
