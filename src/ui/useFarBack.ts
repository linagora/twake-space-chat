import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, type RefObject } from 'react'

import { type ChatView } from '@/application/useCases/fetchChatView'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

/**
 * A view far back, after a jump to a pin or a link: the pages below it as
 * the reader goes down, and the way back to the latest messages.
 *
 * How it works: a TanStack Query mutation calls `loadNewerMessages` from the
 * anchor (the message jumped to), then invalidates the views of the room,
 * which read again. A list that does not fill the screen gets no scroll, so
 * an Effect asks for the next page by itself; the reader's scroll asks
 * through `loadNewer`. Once the view of the anchor reaches the latest
 * messages (it met them, or the message could not be found and the latest
 * view came instead), it is put in the cache as the latest view, so that no
 * older copy of it shows in between, and `onDrop` lets the anchor go.
 *
 * Used by: useTimelineHistory.
 */
export function useFarBack({
  roomId,
  view,
  anchorEventId,
  isJumping,
  scroller,
  onDrop
}: {
  roomId: string
  view: ChatView | null | undefined
  /** The message far back the view is around; none: the latest view. */
  anchorEventId: string | null | undefined
  /** The view of a new anchor is on its way: the previous one shows. */
  isJumping: boolean | undefined
  scroller: RefObject<HTMLDivElement | null>
  /** The view of the anchor reaches the latest messages. */
  onDrop: () => void
}): {
  /** The view stops short of the latest messages. */
  isDetached: boolean
  /** Asks for the next page below, unless one is coming or there is none. */
  loadNewer: () => void
} {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const isDetached = Boolean(view?.hasNewerMessages)
  const isAnchorView = Boolean(anchorEventId && view && !isJumping)
  const { mutate, isPending } = useMutation({
    mutationFn: async (from: string) => {
      await app.messages.loadNewerMessages(roomId, from)
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
    }
  })
  // The anchor to page down from, while a page may come
  const from = isAnchorView && isDetached && !isPending ? anchorEventId : null
  useEffect(() => {
    const element = scroller.current
    // Nothing to scroll: the page does not fill the timeline
    if (from && element && element.scrollHeight <= element.clientHeight) {
      mutate(from)
    }
  }, [from, mutate, scroller])
  const isDropped = isAnchorView && !isDetached
  useEffect(() => {
    if (!isDropped || !view) return
    queryClient.setQueryData(chatKeys.chatView(accountKey, roomId), view)
    onDrop()
    // `onDrop` is new at each render: the Effect runs again, and does
    // nothing until a view drops
  }, [isDropped, view, queryClient, accountKey, roomId, onDrop])
  return {
    isDetached,
    loadNewer: () => {
      if (from) mutate(from)
    }
  }
}
