import { type RefObject } from 'react'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { findFirstUnreadId } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { useReadLanding, useReadOnScreen } from './useReadOnScreen'

/**
 * What an open room reads, and where its unread messages start.
 *
 * How it works: the landing of a space is read as it shows
 * (`useReadLanding`); a conversation reads only what is on screen
 * (`useReadOnScreen`, D558, D575), which also gives the first message that
 * was new when the room opened. Until that is known, the first unread message
 * is found from the count of the room. A view far back (a jump to a pin or a
 * link) reads nothing: the unread messages lie below what it shows.
 *
 * Used by: ChatPane.
 */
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
  /** The count the row of the room shows; one for its dot (D615). */
  rowUnread: number
  /** The count of the main timeline alone, without the threads. */
  mainUnread: number
  /** That count came from the room, after the first sync. */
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
    // Not before the count: it opens at the bottom, and would read it all.
    // Nor far back: its last message is no latest one (D575)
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
