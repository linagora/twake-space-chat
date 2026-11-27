import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type RefObject } from 'react'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { mayLackReadPoint } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { type ConversationRoom } from './useConversationRoom'
import { useReadOnOpen } from './useReadOnOpen'

/** Past this, the room opens with what it holds, and the reader stays there. */
const LOAD_TIMEOUT_MS = 5000

type Phase = 'unknown' | 'loading' | 'done'

/**
 * Where an open room starts and what it reads (`useReadOnOpen`), once its
 * history is back to where the user stopped (`useUnreadHistory`): until then
 * nothing is read, and no place is taken.
 *
 * Used by: ChatPane.
 */
export function useRoomOpening(
  roomId: string,
  room: ConversationRoom,
  scroller: RefObject<HTMLElement | null>
): {
  firstNewId: string | null
  firstUnreadId: string | null
  /** The count is in and its history too: the room may place the reader. */
  isReadyToOpen: boolean
  /** Older messages are on their way. */
  isLoadingHistory: boolean
} {
  const history = useUnreadHistory({
    roomId,
    view: room.view,
    // The card of a space shows no timeline
    unread: room.isLanding ? 0 : room.mainUnread,
    isUnreadKnown: room.isUnreadKnown
  })
  const read = useReadOnOpen({
    roomId,
    isLanding: room.isLanding,
    rowUnread: room.unread,
    mainUnread: room.mainUnread,
    isUnreadKnown: history.isReadyToOpen,
    view: room.view,
    scroller
  })
  return {
    ...read,
    isReadyToOpen: history.isReadyToOpen,
    isLoadingHistory: history.isLoading
  }
}

/**
 * Reads the history of the open room back to where the user stopped, once
 * while it stays open: a mention received while away, far back, is then
 * counted and reached.
 *
 * How it works: decided during render as soon as the view and the count are
 * known (`mayLackReadPoint`): a room with nothing to load is `done` in that
 * very render, with no delay. Else an Effect asks for the load, then reads the
 * view and the counts again (TanStack Query invalidation) before it says
 * `done`; a refusal, an error or 5 s without an answer say it too.
 *
 * Used by: useRoomOpening.
 *
 * @returns `isReadyToOpen`: the count is in and its history too, the room
 * may place the reader and send read receipts; `isLoading`: older messages
 * are on their way.
 */
function useUnreadHistory({
  roomId,
  view,
  unread,
  isUnreadKnown
}: {
  roomId: string
  view: ChatView | null | undefined
  /** The count of the main timeline. */
  unread: number
  isUnreadKnown: boolean
}): { isReadyToOpen: boolean; isLoading: boolean } {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [phase, setPhase] = useState<Phase>('unknown')
  if (phase === 'unknown' && isUnreadKnown && view) {
    setPhase(mayLackReadPoint(view, unread) ? 'loading' : 'done')
  }
  const isLoading = phase === 'loading'
  useEffect(() => {
    if (!isLoading) return
    const open = (): void => {
      setPhase('done')
    }
    const timer = setTimeout(open, LOAD_TIMEOUT_MS)
    const load = async (): Promise<void> => {
      try {
        await app.messages.loadUnreadHistory(roomId)
        // Pages read before a refusal count too: read again either way
        await Promise.all(
          [
            chatKeys.chatView(accountKey, roomId),
            chatKeys.timelineUnread(accountKey, roomId),
            chatKeys.unreadMentions(accountKey, roomId)
          ].map(queryKey => queryClient.invalidateQueries({ queryKey }))
        )
      } finally {
        open()
      }
    }
    // A failed load opens the room as it is: « Load earlier » still pages
    load().catch(() => undefined)
    return () => {
      clearTimeout(timer)
    }
  }, [isLoading, app, accountKey, roomId, queryClient])
  return { isReadyToOpen: isUnreadKnown && phase === 'done', isLoading }
}
