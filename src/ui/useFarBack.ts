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
  const isDetached = Boolean(view?.hasNewerMessages)
  const isAnchorView = Boolean(anchorEventId && view && !isJumping)
  const loadNewer = useNewerPages(
    roomId,
    isAnchorView && isDetached ? anchorEventId : null,
    scroller
  )
  useDropAnchor(roomId, isAnchorView && !isDetached ? view : null, onDrop)
  return { isDetached, loadNewer }
}

/**
 * The pages below `from` (the anchor of a view far back; null: none to
 * read): by itself while the list does not fill the screen, else on a call
 * of the function returned.
 */
function useNewerPages(
  roomId: string,
  from: string | null | undefined,
  scroller: RefObject<HTMLDivElement | null>
): () => void {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { mutate, isPending, submittedAt } = useMutation({
    mutationFn: async (anchorEventId: string) => {
      await app.messages.loadNewerMessages(roomId, anchorEventId)
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
    }
  })
  // One page at a time
  const next = isPending ? null : from
  // Checked again after each page (`submittedAt`): a page that comes at
  // once (no shared worker) is pending and done in one render, and `next`
  // does not change
  useEffect(() => {
    const element = scroller.current
    // Nothing to scroll: the page does not fill the timeline. Put away, a
    // list has no height and fills nothing
    if (
      next &&
      element &&
      element.clientHeight > 0 &&
      element.scrollHeight <= element.clientHeight
    ) {
      mutate(next)
    }
  }, [next, mutate, scroller, submittedAt])
  return () => {
    if (next) mutate(next)
  }
}

/** `joined`, the view of an anchor that reaches the latest messages, becomes the latest view. */
function useDropAnchor(
  roomId: string,
  joined: ChatView | null | undefined,
  onDrop: () => void
): void {
  const { accountKey } = useChatApp()
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!joined) return
    queryClient.setQueryData(chatKeys.chatView(accountKey, roomId), joined)
    onDrop()
    // `onDrop` is new at each render: the Effect runs again, and does
    // nothing until a view drops
  }, [joined, queryClient, accountKey, roomId, onDrop])
}
