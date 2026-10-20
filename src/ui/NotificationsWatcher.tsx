import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { computeTotalUnread, isUnread } from '@/domain/readState'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

const FAVICON_SIZE = 32

/**
 * A blue round icon, with a red dot when something waits: drawn, so that
 * there is no file to host and the badge needs no second image.
 */
function drawFavicon(hasUnread: boolean): string {
  const canvas = document.createElement('canvas')
  canvas.width = FAVICON_SIZE
  canvas.height = FAVICON_SIZE
  const context = canvas.getContext('2d')
  if (!context) return ''
  context.fillStyle = '#297ef2'
  context.beginPath()
  context.arc(16, 16, 14, 0, 2 * Math.PI)
  context.fill()
  if (hasUnread) {
    context.fillStyle = '#e53935'
    context.strokeStyle = '#ffffff'
    context.lineWidth = 2
    context.beginPath()
    context.arc(25, 7, 6, 0, 2 * Math.PI)
    context.fill()
    context.stroke()
  }
  return canvas.toDataURL('image/png')
}

function setFavicon(href: string): void {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
  if (!link) {
    link = document.createElement('link')
    link.rel = 'icon'
    document.head.append(link)
  }
  link.href = href
}

/**
 * Notifications of the browser for what arrives elsewhere, the count of
 * unread rooms in the title of the tab, and a dot on its icon.
 */
export function NotificationsWatcher(): null {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const navigate = useNavigate()
  const location = useLocation()
  const pathname = useRef(location.pathname)
  pathname.current = location.pathname
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))

  useEffect(
    () =>
      app.notifications.watchNotifications({
        isRoomOnScreen: roomId =>
          document.visibilityState === 'visible' &&
          document.hasFocus() &&
          pathname.current === `/rooms/${encodeURIComponent(roomId)}`,
        onOpen: roomId => {
          void navigate(`/rooms/${encodeURIComponent(roomId)}`)
        },
        assistantRequestText: t('notifications.pushAssistantRequest')
      }),
    [app, navigate, t]
  )

  // Notifications with the tab closed follow this device; kept in line at
  // start. On by default (D71): the browser asks its permission at the first
  // click or key of the user, as it refuses to ask at load
  useEffect(() => {
    const syncWebPush = (): void => {
      void app.notifications.syncWebPush?.({
        lang,
        body: t('notifications.pushBody'),
        inRoom: t('notifications.pushInRoom'),
        encryptedBody: t('notifications.pushEncryptedBody'),
        callBody: t('call.isCalling'),
        assistantBody: t('notifications.pushAssistantRequest')
      })
    }
    syncWebPush()
    const { preferences, permission } =
      app.notifications.fetchNotificationDevice()
    if (!preferences.browser || permission !== 'default') return undefined
    const ask = (event: Event): void => {
      stop()
      void app.notifications
        .saveNotificationDevice(
          preferences,
          event.type === 'keydown' ? 'keyboard' : 'pointer'
        )
        .then(syncWebPush)
    }
    const stop = (): void => {
      document.removeEventListener('click', ask, true)
      document.removeEventListener('keydown', ask, true)
    }
    document.addEventListener('click', ask, true)
    document.addEventListener('keydown', ask, true)
    return stop
  }, [app, lang, t])

  // The same total as the Chat badge (D182)
  const { unreadCount } = computeTotalUnread(
    (rooms ?? []).map(entry => entry.unread)
  )
  const hasUnread = (rooms ?? []).some(entry => isUnread(entry.unread))
  // The title names the view (RGAA 8.6), after the count of unread messages
  const openRoomId = /^\/rooms\/([^/]+)/.exec(location.pathname)?.[1]
  const view =
    location.pathname === '/activity'
      ? t('activity.title')
      : openRoomId
        ? rooms?.find(entry => entry.room.id === decodeURIComponent(openRoomId))
            ?.room.name
        : undefined
  useEffect(() => {
    const count = unreadCount > 0 ? `(${String(unreadCount)}) ` : ''
    const name = view ? `${view} · ` : ''
    document.title = `${count}${name}${t('app.title')}`
    setFavicon(drawFavicon(hasUnread))
  }, [unreadCount, hasUnread, view, t])

  return null
}
