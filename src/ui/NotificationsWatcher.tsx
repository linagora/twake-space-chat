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
import { useSyncWebPush } from './useSyncWebPush'

const FAVICON_SIZE = 32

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

export function NotificationsWatcher({
  onOpenRoom
}: {
  onOpenRoom?: (roomId: string) => void
} = {}): null {
  const { t } = useI18n()
  const { app, accountKey, userId, isSupervised } = useChatApp()
  const isBackground = onOpenRoom !== undefined
  const openRoom = useRef(onOpenRoom)
  openRoom.current = onOpenRoom
  const accountsUnread = useAccountsUnread()
  const navigate = useNavigate()
  const location = useLocation()
  const pathname = useRef(location.pathname)
  pathname.current = location.pathname
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const openSegment = /^\/rooms\/([^/]+)/.exec(location.pathname)?.[1]
  const openRoomId = openSegment ? safeDecode(openSegment) : null
  const { data: openView } = useQuery({
    ...chatViewQuery(app, accountKey, openRoomId ?? ''),
    enabled: openRoomId !== null
  })

  useEffect(
    () =>
      isSupervised
        ? undefined
        : app.notifications.watchNotifications({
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
    [app, navigate, t, isBackground, userId, isSupervised]
  )

  const syncWebPush = useSyncWebPush()
  useEffect(() => {
    if (!isSupervised) void syncWebPush()
  }, [syncWebPush, isSupervised])

  let { unreadCount } = computeTotalUnread(
    (rooms ?? []).map(entry => entry.unread)
  )
  let hasUnread = (rooms ?? []).some(entry => isUnread(entry.unread))
  for (const [other, waiting] of accountsUnread) {
    if (other === userId) continue
    unreadCount += waiting.unreadCount
    hasUnread ||= waiting.hasUnread
  }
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
