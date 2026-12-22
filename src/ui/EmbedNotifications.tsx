import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

import { spaceOfRoom } from '@/domain/room'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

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
        isShownByWorker: () => document.visibilityState !== 'visible',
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
