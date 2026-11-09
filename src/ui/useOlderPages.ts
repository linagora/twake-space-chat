import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, type RefObject } from 'react'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { type PlacedMessage } from './scrollMemory'
import { SCROLL_KEYS } from './useReaderMoves'

/**
 * Reads one older page from the server: above the first message of the
 * view far back when there is one (`anchorEventId`), else of the latest
 * view; then the views of the room read again (TanStack Query
 * invalidation).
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
    await app.messages.loadOlderMessages(
      roomId,
      'pointer',
      anchorEventId ?? undefined
    )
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
 * page that does not fill the list, fires no scroll event.
 *
 * Used by: useTimelineHistory.
 */
export function useOlderPages({
  hasOlderMessages,
  hiddenAbove,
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
  const loadOlder = useMutation({
    mutationFn: async () => {
      const element = scroller.current
      const before = element?.scrollHeight ?? 0
      atBottomRef.current = false
      placeRef.current = null
      // Held but not shown: the next page comes from memory, no request
      if (hiddenAbove > 0) showOlder()
      else await readOlderPage()
      requestAnimationFrame(() => {
        if (element) keepReader(element, before, atBottomRef, toBottom)
      })
    }
  })
  const canLoadOlder =
    (hasOlderMessages || hiddenAbove > 0) && !loadOlder.isPending
  useOlderAtTop(scroller, canLoadOlder, loadOlder.mutate)
  return { loadOlder, canLoadOlder }
}

/** After a page came above: the reader stays where they were, or at the bottom if sent there meanwhile. */
function keepReader(
  element: HTMLElement,
  before: number,
  atBottomRef: RefObject<boolean>,
  toBottom: () => void
): void {
  // Sent to the bottom while the page came: they stay there
  if (atBottomRef.current) {
    toBottom()
    return
  }
  // Keep the reader where they were.
  // ponytail: a page below that came meanwhile (a view far back that
  // does not fill the screen asks both at once) moves them by its
  // height; keep a message in place (placeMessage) if it shows
  element.scrollTop = element.scrollHeight - before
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
    const atTop = (): void => {
      if (element.scrollTop <= 0) mutate()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (SCROLL_KEYS.has(event.key)) atTop()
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
