import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'

import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { placeMessage, type PlacedMessage } from './scrollMemory'
import { isAimedAt, SCROLL_KEYS } from './useReaderMoves'

/**
 * Reads one older page from the server: above the first message of the
 * view far back when there is one (`anchorEventId`), else of the latest
 * view; then the views of the room read again (TanStack Query
 * invalidation). Throws when the server did not give the page.
 *
 * Used by: useTimelineHistory, for useOlderPages and useDateJump.
 */
export function useReadOlderPage(
  roomId: string,
  anchorEventId: string | null | undefined
): () => Promise<void> {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  return async () => {
    const result = await app.messages.loadOlderMessages(
      roomId,
      'pointer',
      anchorEventId ?? undefined
    )
    // Told to the caller (the date jump stops on it), never swallowed
    if (!result.ok) throw new Error(result.error)
    await queryClient.invalidateQueries({
      queryKey: chatKeys.chatView(accountKey, roomId)
    })
  }
}

/**
 * The next page up: from memory while the window hides messages above it
 * (`showOlder`, no request), else from the server; the reader stays on the
 * message they were reading as the page comes above it.
 *
 * How it works: a TanStack Query mutation, asked by the button, by the
 * reader's own scroll near the top (useTimelineHistory) and by an Effect
 * here when nothing scrolls: a wheel or touch at the very top, or a first
 * page that does not fill the list, fires no scroll event. As it starts,
 * it follows the first message shown and its distance from the top of the
 * list while the reader keeps scrolling; when the page shows, a layout
 * Effect (after React wrote the page in the DOM, before the browser paints)
 * puts that message back at that distance, or the reader at the bottom if
 * sent there meanwhile. It corrects whatever the browser's scroll anchoring
 * did, or did not do (Safari has none).
 *
 * Used by: useTimelineHistory.
 */
export function useOlderPages({
  hasOlderMessages,
  hiddenAbove,
  shownMessages,
  showOlder,
  readOlderPage,
  toBottom,
  scroller,
  atBottomRef,
  placeRef
}: {
  /** The server holds messages older than the view. */
  hasOlderMessages: boolean
  /** Messages held above the window. */
  hiddenAbove: number
  /** What the window shows: its first message is the one kept in place. */
  shownMessages: readonly Message[]
  showOlder: () => void
  readOlderPage: () => Promise<void>
  toBottom: () => void
  scroller: RefObject<HTMLDivElement | null>
  atBottomRef: RefObject<boolean>
  placeRef: RefObject<PlacedMessage | null>
}): {
  loadOlder: { isPending: boolean; mutate: () => void }
  canLoadOlder: boolean
} {
  const follow = useKeptAbovePage({
    firstShownId: shownMessages[0]?.id,
    scroller,
    atBottomRef,
    toBottom
  })
  const loadOlder = useMutation({
    mutationFn: async () => {
      follow()
      atBottomRef.current = false
      placeRef.current = null
      // Held but not shown: the next page comes from memory, no request
      if (hiddenAbove > 0) showOlder()
      else await readOlderPage()
    }
  })
  const canLoadOlder =
    (hasOlderMessages || hiddenAbove > 0) && !loadOlder.isPending
  useOlderAtTop(scroller, canLoadOlder, loadOlder.mutate)
  return { loadOlder, canLoadOlder }
}

/**
 * Keeps the first message shown where the reader sees it while a page comes
 * above it: `follow` (as the page is asked) follows it, and once the first
 * message shown is another one, a layout Effect puts it back, or the reader
 * at the bottom if sent there meanwhile.
 */
function useKeptAbovePage({
  firstShownId,
  scroller,
  atBottomRef,
  toBottom
}: {
  firstShownId: string | undefined
  scroller: RefObject<HTMLDivElement | null>
  atBottomRef: RefObject<boolean>
  toBottom: () => void
}): () => void {
  const followed = useRef<FollowedMessage | null>(null)
  // The page is in the DOM, not painted yet: the reader sees no jump
  useLayoutEffect(() => {
    const message = followed.current
    if (!message || message.messageId === firstShownId) return
    followed.current = null
    message.stop()
    const element = scroller.current
    // Sent to the bottom while the page came: they stay there
    if (atBottomRef.current) toBottom()
    else if (element) placeMessage(element, message.messageId, message.offset)
  }, [firstShownId, scroller, atBottomRef, toBottom])
  useEffect(() => () => followed.current?.stop(), [])
  return () => {
    followed.current?.stop()
    // ponytail: a page that never shows (an error, nothing older) leaves
    // this one listener until the next page; drop it in onSettled if a
    // page can end without showing on a hot path
    followed.current = followMessage(scroller.current, firstShownId)
  }
}

/** A message whose distance from the top of the list is followed, until `stop`. */
type FollowedMessage = PlacedMessage & { stop: () => void }

/**
 * Follows where `messageId` sits under the top of the list as the reader
 * scrolls (their momentum while a page comes is theirs to keep): one
 * passive listener, two measures per scroll. Null without a list or the
 * message in it.
 */
function followMessage(
  element: HTMLElement | null,
  messageId: string | undefined
): FollowedMessage | null {
  const target = messageId && document.getElementById(`message-${messageId}`)
  if (!element || !target) return null
  const offsetNow = (): number =>
    target.getBoundingClientRect().top - element.getBoundingClientRect().top
  const message: FollowedMessage = {
    messageId,
    offset: offsetNow(),
    stop: () => {
      element.removeEventListener('scroll', onScroll)
    }
  }
  function onScroll(): void {
    message.offset = offsetNow()
  }
  element.addEventListener('scroll', onScroll, { passive: true })
  return message
}

/**
 * A wheel or touch at the very top, or on a list that does not scroll,
 * fires no scroll event: ask for the next page here.
 */
function useOlderAtTop(
  scroller: RefObject<HTMLDivElement | null>,
  canLoadOlder: boolean,
  mutate: () => void
): void {
  useEffect(() => {
    const element = scroller.current
    if (!element || !canLoadOlder) return
    // Put away, a list has no height and reads as at its top
    const atTop = (): void => {
      if (element.clientHeight > 0 && element.scrollTop <= 0) mutate()
    }
    // A space typed in a composer is no scroll
    const onKey = (event: KeyboardEvent): void => {
      if (SCROLL_KEYS.has(event.key) && isAimedAt(event, element)) atTop()
    }
    // Nothing to scroll: the first page does not fill the timeline. A list
    // with no height (put away behind the call thread, not laid out) fills
    // nothing: it would page the whole history in
    if (
      element.clientHeight > 0 &&
      element.scrollHeight <= element.clientHeight
    )
      mutate()
    element.addEventListener('wheel', atTop, { passive: true })
    element.addEventListener('touchmove', atTop, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      element.removeEventListener('wheel', atTop)
      element.removeEventListener('touchmove', atTop)
      window.removeEventListener('keydown', onKey)
    }
  }, [scroller, canLoadOlder, mutate])
}
