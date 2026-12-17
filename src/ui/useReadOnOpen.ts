import { type RefObject } from 'react'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { findFirstUnreadId } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { useReadLanding, useReadOnScreen } from './useReadOnScreen'

export function useReadOnOpen({
  roomId,
  isLanding,
  rowUnread,
  mainUnread,
  isUnreadKnown,
  view,
  scroller
}: {
  roomId: string
  isLanding: boolean
  rowUnread: number
  mainUnread: number
  isUnreadKnown: boolean
  view: ChatView | null | undefined
  scroller: RefObject<HTMLElement | null>
}): { firstNewId: string | null; firstUnreadId: string | null } {
  const { app } = useChatApp()
  const isLatest = !view?.hasNewerMessages
  useReadLanding(isLanding, roomId, rowUnread, app.rooms.markRoomAsRead)
  const firstNewId = useReadOnScreen({
    roomId,
    unread: mainUnread,
    messages: isUnreadKnown && isLatest ? view?.messages : undefined,
    scroller,
    read: app.rooms.readOnScreen
  })
  return {
    firstNewId,
    firstUnreadId:
      firstNewId ??
      (view && isLatest && mainUnread > 0
        ? findFirstUnreadId(view.messages, mainUnread)
        : null)
  }
}
