import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { computeTotalUnread, isUnread } from '@/domain/readState'
import { safeDecode } from '@/domain/safeDecode'

import { useAccountsUnread } from './accounts'
import { askToAnswer } from './calls/answerRequest'
import { useChatApp } from './chatAppContext'
import { chatViewQuery, roomListQuery } from './queries'
import { routeTitle } from './routeTitle'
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
 * unread rooms in the title of the tab, and a dot on its icon. For an account
 * not on screen (D373), `onOpenRoom` puts it on screen at the room clicked,
 * and the title stays the one of the account on screen.
 */
export function NotificationsWatcher({
  onOpenRoom
}: {
  onOpenRoom?: (roomId: string) => void
} = {}): null {
  const { t, lang } = useI18n()
  const { app, accountKey, userId } = useChatApp()
  const isBackground = onOpenRoom !== undefined
  const openRoom = useRef(onOpenRoom)
  openRoom.current = onOpenRoom
  const accountsUnread = useAccountsUnread()
  const navigate = useNavigate()
  const location = useLocation()
  const pathname = useRef(location.pathname)
  pathname.current = location.pathname
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  // A broken escape in the address names no room (#1446)
  const openSegment = /^\/rooms\/([^/]+)/.exec(location.pathname)?.[1]
  const openRoomId = openSegment ? safeDecode(openSegment) : null
  // A chat deleted by the user is out of the list, not out of the tab title
  const { data: openView } = useQuery({
    ...chatViewQuery(app, accountKey, openRoomId ?? ''),
    enabled: openRoomId !== null
  })

  useEffect(
    () =>
      app.notifications.watchNotifications({
        isRoomOnScreen: roomId =>
          !isBackground &&
          document.visibilityState === 'visible' &&
          document.hasFocus() &&
          pathname.current === `/rooms/${encodeURIComponent(roomId)}`,
        onOpen: (roomId, isAnswer) => {
          if (isAnswer) askToAnswer(roomId, userId)
          if (openRoom.current) openRoom.current(roomId)
          else void navigate(`/rooms/${encodeURIComponent(roomId)}`)
        },
        assistantRequestText: t('notifications.pushAssistantRequest')
      }),
    [app, navigate, t, isBackground, userId]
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
        callAnswer: t('call.joinTitle'),
        callDecline: t('call.decline'),
        assistantBody: t('notifications.pushAssistantRequest')
      })
    }
    syncWebPush()
    const { preferences, permission } =
      app.notifications.fetchNotificationDevice()
    // The account on screen asks the browser, once for all
    if (isBackground || !preferences.browser || permission !== 'default') {
      return undefined
    }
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
  }, [app, lang, t, isBackground])

  // The same total as the Chat badge (D182), with the other accounts (D373)
  let { unreadCount } = computeTotalUnread(
    (rooms ?? []).map(entry => entry.unread)
  )
  let hasUnread = (rooms ?? []).some(entry => isUnread(entry.unread))
  for (const [other, waiting] of accountsUnread) {
    if (other === userId) continue
    unreadCount += waiting.unreadCount
    hasUnread ||= waiting.hasUnread
  }
  // The title names the view (RGAA 8.6), after the count of unread messages
  const view =
    routeTitle(location.pathname, t) ??
    (openRoomId
      ? (rooms?.find(entry => entry.room.id === openRoomId)?.room.name ??
        openView?.info.name)
      : undefined)
  useEffect(() => {
    if (isBackground) return
    const count = unreadCount > 0 ? `(${String(unreadCount)}) ` : ''
    const name = view ? `${view} · ` : ''
    document.title = `${count}${name}${t('app.title')}`
    setFavicon(drawFavicon(hasUnread))
  }, [unreadCount, hasUnread, view, t, isBackground])

  return null
}
