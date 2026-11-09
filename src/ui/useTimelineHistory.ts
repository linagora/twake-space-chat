import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject
} from 'react'
import { useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'
import { type Message } from '@/domain/message'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import {
  chooseOpening,
  placeMessage,
  readPosition,
  savedPosition,
  savePosition
} from './scrollMemory'
import { useFarBack } from './useFarBack'
import { useLinkKey } from './useLinkKey'
import { useTimelineWindow, type ShownTimeline } from './useTimelineWindow'

// Share of the history scrolled, up or down, past which the next page loads
const PAGE_AT_SCROLLED = 0.8
// A scroll this soon after the wheel, a touch, a key or the scroll bar is
// the reader's own
const READER_SCROLL_MS = 1000
const SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
])
/**
 * Pages read back to reach a date (`?date=`), 30 messages each.
 * ponytail: the live timeline paged back; a timeline around the event of
 * `/timestamp_to_event` if users jump further than 600 messages
 */
const MAX_DATE_PAGES = 20
/** « Jump to the beginning » is a jump to this day: no page limit, it reads to the first message. */
export const BEGINNING_DATE = '1970-01-01'

/** The start of the day of `?date=`, epoch ms, or null without one. */
function dayStartOf(date: string | null): number | null {
  return date ? new Date(`${date}T00:00:00`).getTime() : null
}

/** The reader went most of the way to the top, or to the bottom. */
function isNearEnd(element: HTMLElement, end: 'top' | 'bottom'): boolean {
  const scrollable = element.scrollHeight - element.clientHeight
  return end === 'top'
    ? element.scrollTop < scrollable * (1 - PAGE_AT_SCROLLED)
    : element.scrollTop > scrollable * PAGE_AT_SCROLLED
}

/**
 * A wheel, a touch or a key aimed at the timeline: not one on the room list
 * or in the composer beside it, which would ask for older messages as the
 * room opens (the reader put back near the top of its window).
 */
function isAimedAt(event: Event, timeline: HTMLElement | null): boolean {
  const { target } = event
  if (!timeline || !(target instanceof Node)) return false
  // A key with nothing focused scrolls the timeline last pressed
  return timeline.contains(target) || target === document.body
}

/** Messages of others below `leftAtId`, the last one seen at the bottom. */
function countNewBelow(
  messages: readonly Message[],
  leftAtId: string | null
): number {
  const leftAt =
    leftAtId === null ? -1 : messages.findIndex(m => m.id === leftAtId)
  return leftAt < 0
    ? 0
    : messages
        .slice(leftAt + 1)
        .filter(message => !message.isOwn && message.notice !== 'deleted')
        .length
}

/**
 * The scroll of the message list: stays at the bottom while messages
 * arrive, counts those that come below a reader who went up, reads older pages back (by the button, by the reader scrolling up,
 * to reach a date) and keeps the reader where they were.
 *
 * A linked message out of what is loaded (a pin, a link far back) is reached
 * by one jump: the hook sets the anchor (`onAnchor`), ChatPane reads the view
 * around it, the pages below come as the reader goes down
 * (`useFarBack`), and the anchor goes once the view meets the latest
 * messages or on « Jump to latest ».
 *
 * Of what it holds, the list mounts a window (`useTimelineWindow`): the
 * pages above it show from memory before one is asked from the server.
 *
 * Used by: ChatPane.
 */
export function useTimelineHistory({
  roomId,
  view,
  focusEventId,
  firstUnreadId = null,
  isHidden = false,
  isUnreadKnown = true,
  anchorEventId,
  onAnchor,
  isJumping,
  scroller,
  shown: listed
}: {
  roomId: string
  view: ChatView | null | undefined
  /** The message a link points to (`?event=`): scrolled to. */
  focusEventId: string | null
  /** The first message unread when the room opened: where a room never left opens. */
  firstUnreadId?: string | null
  /** The list is put away (a thread shows instead): its place comes back with it. */
  isHidden?: boolean
  /** False until the room says what is unread: where it opens depends on it. */
  isUnreadKnown?: boolean
  /** The message far back the view is around (a jump), null: the latest. */
  anchorEventId?: string | null
  /** Jumps to a message far back, or back to the latest messages (null). */
  onAnchor?: (anchorEventId: string | null) => void
  /** The view of a new anchor is on its way: the previous one shows. */
  isJumping?: boolean
  scroller: RefObject<HTMLDivElement | null>
  /** What the timeline lists, before the window: the messages of the view by default. */
  shown?: ShownTimeline
}): {
  /** What the list mounts: the window over what it lists. */
  shown: ShownTimeline
  /** Messages held above the window: older history to show. */
  hiddenAbove: number
  loadOlder: { isPending: boolean; mutate: () => void }
  /** Down to the last message, and the next ones to arrive are shown. */
  stickToBottom: () => void
  /** For the Timeline: whether the reader is at the bottom. */
  atBottom: RefObject<boolean>
  /** The reader left the bottom (re-renders, unlike `atBottom`). */
  isAway: boolean
  /** Messages of others that came since the reader left the bottom. */
  newBelow: number
  onScroll: (isAtBottom: boolean) => void
  /** Keeps the message the reader was on where it was while heights change. */
  keepPlace: () => void
  /** Notes where the reader is, before the list is put away. */
  leave: () => void
} {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const atBottom = useRef(true)
  // When the reader last moved the page themself: only their own scrolling
  // asks for older messages, never the reader put back where they were
  // after a page (which moved the timeline again, D19)
  const movedByReaderAt = useRef(0)
  // The message put back at its place, until the reader moves: images and
  // videos load after it and change the heights above (D83)
  const place = useRef<{ messageId: string; offset: number } | null>(null)
  useEffect(() => {
    const mark = (event: Event): void => {
      if (event instanceof KeyboardEvent && !SCROLL_KEYS.has(event.key)) return
      // The scroll bar is the timeline itself; a button in it is not
      if (
        event instanceof PointerEvent &&
        (event.buttons === 0 || event.target !== scroller.current)
      )
        return
      if (
        !(event instanceof PointerEvent) &&
        !isAimedAt(event, scroller.current)
      )
        return
      movedByReaderAt.current = Date.now()
      place.current = null
    }
    const types = [
      'wheel',
      'touchmove',
      'keydown',
      'pointermove',
      'pointerdown'
    ]
    for (const type of types) {
      window.addEventListener(type, mark, { capture: true, passive: true })
    }
    return () => {
      for (const type of types) {
        window.removeEventListener(type, mark, { capture: true })
      }
    }
  }, [scroller])

  const messages = view?.messages ?? []
  // « Go to a date »: the window reaches its first message held at once
  const focusDate = searchParams.get('date')
  const timelineWindow = useTimelineWindow({
    roomId,
    shown: listed ?? { messages, lines: view?.lines },
    reach: { ids: [firstUnreadId, focusEventId], since: dayStartOf(focusDate) },
    anchor: anchorEventId
  })
  const { hiddenAbove, showOlder } = timelineWindow
  const lastId = messages.at(-1)?.id ?? ''
  const toBottom = useCallback((): void => {
    atBottom.current = true
    place.current = null
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }, [scroller, atBottom])
  // Stay at the bottom while new messages arrive, unless the user scrolled up
  useEffect(() => {
    if (atBottom.current) toBottom()
  }, [messages.length, lastId, toBottom])

  // Where the reader is, kept for the next time the room opens (in memory)
  const opened = useRef(false)
  const leave = useCallback((): void => {
    const element = scroller.current
    if (!opened.current || !element || element.clientHeight === 0) return
    savePosition(
      roomId,
      atBottom.current ? 'bottom' : (readPosition(element) ?? 'bottom')
    )
  }, [roomId, scroller])
  // Layout: the list is still in the page, which a passive cleanup no
  // longer finds
  useLayoutEffect(() => leave, [leave])

  const putBack = useCallback(
    (messageId: string, offset: number): void => {
      const element = scroller.current
      if (!element) return
      atBottom.current = false
      place.current = { messageId, offset }
      placeMessage(element, messageId, offset)
    },
    [scroller, atBottom]
  )
  // Open where the reader left, else at the first unread, else at the
  // bottom; a link (`?event=`) has its own effect below
  useEffect(() => {
    const element = scroller.current
    if (opened.current || isHidden || !isUnreadKnown) return
    if (!element || messages.length === 0) return
    if (element.clientHeight === 0) return
    opened.current = true
    const opening = chooseOpening({
      focusEventId,
      saved: savedPosition(roomId),
      firstUnreadId,
      isLoaded: id => messages.some(message => message.id === id)
    })
    if (opening.kind === 'anchor') {
      putBack(opening.messageId, opening.offset)
    } else if (opening.kind === 'unread') {
      const target = document.getElementById(`message-${opening.messageId}`)
      const top = element.getBoundingClientRect().top
      // Already in view at the bottom: nothing to go up to
      if (!target || target.getBoundingClientRect().top >= top) return
      // Under its « New messages » separator
      const divider = target.previousElementSibling
      const offset =
        divider?.getAttribute('role') === 'separator'
          ? target.getBoundingClientRect().top -
            divider.getBoundingClientRect().top
          : 0
      putBack(opening.messageId, offset)
    }
    // `opened` makes it run once; the rest only follows the render
  }, [
    messages,
    isHidden,
    isUnreadKnown,
    focusEventId,
    firstUnreadId,
    roomId,
    scroller,
    putBack
  ])
  // A list shown again after a thread: back to where it was put away
  const wasHidden = useRef(isHidden)
  useLayoutEffect(() => {
    if (wasHidden.current && !isHidden) {
      const saved = savedPosition(roomId)
      if (saved === 'bottom' || !saved) toBottom()
      else putBack(saved.messageId, saved.offset)
    }
    wasHidden.current = isHidden
  }, [isHidden, roomId, putBack, toBottom])

  // The last message the reader saw at the bottom, once they left it
  const [leftAtId, setLeftAtId] = useState<string | null>(null)
  const newBelow = countNewBelow(messages, leftAtId)

  const loadOlderPage = async (): Promise<void> => {
    // Above the first message of the view far back, when there is one
    await app.messages.loadOlderMessages(
      roomId,
      'pointer',
      anchorEventId ?? undefined
    )
    await queryClient.invalidateQueries({
      queryKey: chatKeys.chatView(accountKey, roomId)
    })
  }
  // The pages read back to reach a date, past what is held
  const olderPage = useMutation({ mutationFn: loadOlderPage })
  const loadOlder = useMutation({
    mutationFn: async () => {
      const element = scroller.current
      const before = element?.scrollHeight ?? 0
      atBottom.current = false
      place.current = null
      // Held but not shown: the next page comes from memory, no request
      if (hiddenAbove > 0) showOlder()
      else await loadOlderPage()
      requestAnimationFrame(() => {
        if (!element) return
        // Sent to the bottom while the page came: they stay there
        if (atBottom.current) {
          toBottom()
          return
        }
        // Keep the reader where they were.
        // ponytail: a page below that came meanwhile (a view far back that
        // does not fill the screen asks both at once) moves them by its
        // height; keep a message in place (placeMessage) if it shows
        element.scrollTop = element.scrollHeight - before
      })
    }
  })

  // A linked message out of what is loaded: one jump to it (the anchor).
  // Each link counts, even to the message already linked (a pinned message
  // pressed again after the reader went down)
  const linkKey = useLinkKey()
  const link = focusEventId && `${linkKey}\n${focusEventId}`
  // The link the reader reached or left: only a new one moves them again,
  // never a page, a sync or the search that keeps it in the address
  const endedLink = useRef<string | null>(null)
  const isSearchShown = searchParams.has('q')
  // The address no longer holds the jump, so Back and a reload do not repeat
  // it. A search keeps its message there (`q`)
  const leaveAddress = useCallback((): void => {
    if (isSearchShown) return
    setSearchParams(
      params => {
        params.delete('event')
        return params
      },
      { replace: true }
    )
  }, [isSearchShown, setSearchParams])
  const stickToBottom = useCallback((): void => {
    endedLink.current = link
    if (link) leaveAddress()
    // The latest view comes in place of the one far back; the Effect that
    // keeps the bottom shows its end once it renders
    onAnchor?.(null)
    toBottom()
  }, [link, leaveAddress, onAnchor, toBottom])
  const isFocusLoaded = focusEventId
    ? messages.some(message => message.id === focusEventId)
    : false
  useEffect(() => {
    // Gone from the address: Back to it is a link again
    if (!focusEventId) endedLink.current = null
    if (!focusEventId || endedLink.current === link) return
    if (isFocusLoaded) {
      endedLink.current = link
      atBottom.current = false
      place.current = null
      document
        .getElementById(`message-${focusEventId}`)
        ?.scrollIntoView({ block: 'center' })
      leaveAddress()
      return
    }
    if (anchorEventId !== focusEventId) onAnchor?.(focusEventId)
  }, [focusEventId, link, leaveAddress, isFocusLoaded, anchorEventId, onAnchor])
  const farBack = useFarBack({
    roomId,
    view,
    anchorEventId,
    isJumping,
    scroller,
    // Its link goes with the anchor, else it would be asked again
    onDrop: () => {
      endedLink.current = link
      onAnchor?.(null)
    }
  })

  // « Go to a date »: read the history back to that day, then show its
  // first message as a linked one (`?event=`)
  const dateTries = useRef(0)
  useEffect(() => {
    const start = dayStartOf(focusDate)
    // A page on its way is waited for: the last one counts too
    if (start === null || !view || olderPage.isPending) return
    const oldest = view.messages[0]
    if (
      oldest &&
      oldest.sentAt > start &&
      view.hasOlderMessages &&
      (focusDate === BEGINNING_DATE || dateTries.current < MAX_DATE_PAGES)
    ) {
      // Only pages from the server count: what is held shows at once
      dateTries.current += 1
      olderPage.mutate()
      return
    }
    dateTries.current = 0
    const target =
      view.messages.find(message => message.sentAt >= start) ??
      view.messages.at(-1)
    setSearchParams(target ? { event: target.id } : {}, { replace: true })
  }, [focusDate, view, olderPage.isPending, olderPage.mutate, setSearchParams])

  // A wheel or touch at the very top, or on a list that does not scroll,
  // fires no scroll event: ask for the next page here
  const canLoadOlder =
    (Boolean(view?.hasOlderMessages) || hiddenAbove > 0) && !loadOlder.isPending
  useEffect(() => {
    const element = scroller.current
    if (!element || !canLoadOlder) return
    const atTop = (): void => {
      if (element.scrollTop <= 0) loadOlder.mutate()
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
      loadOlder.mutate()
    element.addEventListener('wheel', atTop, { passive: true })
    element.addEventListener('touchmove', atTop, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      element.removeEventListener('wheel', atTop)
      element.removeEventListener('touchmove', atTop)
      window.removeEventListener('keydown', onKey)
    }
  }, [scroller, canLoadOlder, loadOlder.mutate])

  return {
    shown: timelineWindow.shown,
    hiddenAbove,
    loadOlder,
    stickToBottom,
    atBottom,
    leave,
    keepPlace: () => {
      const kept = place.current
      const element = scroller.current
      if (kept && element && !atBottom.current) {
        placeMessage(element, kept.messageId, kept.offset)
      }
    },
    // Far back, the latest messages are away even at the end of the list
    isAway: leftAtId !== null || farBack.isDetached,
    newBelow,
    onScroll: isAtBottom => {
      // Only a change re-renders: the scroll fires on every frame
      setLeftAtId(current =>
        isAtBottom ? null : (current ?? (lastId || null))
      )
      // The end of a view far back is no bottom: a page that comes below
      // it is not followed down, the reader reads it
      if (anchorEventId && farBack.isDetached) atBottom.current = false
      const element = scroller.current
      if (!element || Date.now() - movedByReaderAt.current >= READER_SCROLL_MS)
        return
      // Read 80 % of the way up: the next page comes before the top
      if (canLoadOlder && isNearEnd(element, 'top')) loadOlder.mutate()
      // And down, below a message far back
      if (isNearEnd(element, 'bottom')) farBack.loadNewer()
    }
  }
}
