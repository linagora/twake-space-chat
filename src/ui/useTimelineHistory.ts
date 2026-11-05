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

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import {
  chooseOpening,
  placeMessage,
  readPosition,
  savedPosition,
  savePosition
} from './scrollMemory'
import { useLinkKey } from './useLinkKey'

/** Pages of history read back at most to reach a linked message. */
const MAX_FOCUS_PAGES = 10
// Share of the history scrolled up past which the next page loads
const OLDER_AT_SCROLLED = 0.8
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

/**
 * The scroll of the message list: stays at the bottom while messages
 * arrive, counts those that come below a reader who went up, reads older pages back (by the button, by the reader scrolling up,
 * to reach a linked message or a date) and keeps the reader where they were.
 */
export function useTimelineHistory({
  roomId,
  view,
  focusEventId,
  firstUnreadId = null,
  isHidden = false,
  isUnreadKnown = true,
  scroller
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
  scroller: RefObject<HTMLDivElement | null>
}): {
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
  const leftAt =
    leftAtId === null ? -1 : messages.findIndex(m => m.id === leftAtId)
  const newBelow =
    leftAt < 0
      ? 0
      : messages
          .slice(leftAt + 1)
          .filter(message => !message.isOwn && message.notice !== 'deleted')
          .length

  // The linked message the history is read back to, until it is shown
  const focusTarget = useRef<string | null>(null)
  const loadOlder = useMutation({
    mutationFn: async () => {
      const element = scroller.current
      const before = element?.scrollHeight ?? 0
      atBottom.current = false
      place.current = null
      await app.messages.loadOlderMessages(roomId, 'pointer')
      await queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
      requestAnimationFrame(() => {
        if (!element) return
        // The page brought the linked message: show it, never the place
        // the reader was, which would undo the scroll to it
        const target =
          focusTarget.current &&
          document.getElementById(`message-${focusTarget.current}`)
        if (target) {
          focusTarget.current = null
          target.scrollIntoView({ block: 'center' })
          return
        }
        // Sent to the bottom while the page came: they stay there
        if (atBottom.current) {
          toBottom()
          return
        }
        // Keep the reader where they were
        element.scrollTop = element.scrollHeight - before
      })
    }
  })

  // A linked message out of what is loaded: read the history back to it.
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
    focusTarget.current = null
    if (link) leaveAddress()
    toBottom()
  }, [link, leaveAddress, toBottom])
  const focusTries = useRef(0)
  const isFocusLoaded = focusEventId
    ? messages.some(message => message.id === focusEventId)
    : false
  useEffect(() => {
    focusTries.current = 0
    focusTarget.current = null
  }, [focusEventId, linkKey])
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
    if (
      view?.hasOlderMessages &&
      !loadOlder.isPending &&
      focusTries.current < MAX_FOCUS_PAGES
    ) {
      focusTries.current += 1
      focusTarget.current = focusEventId
      loadOlder.mutate()
    }
  }, [
    focusEventId,
    link,
    leaveAddress,
    isFocusLoaded,
    view?.hasOlderMessages,
    loadOlder.isPending,
    loadOlder.mutate
  ])

  // « Go to a date »: read the history back to that day, then show its
  // first message as a linked one (`?event=`)
  const focusDate = searchParams.get('date')
  const dateTries = useRef(0)
  useEffect(() => {
    if (!focusDate || !view) return
    const start = new Date(`${focusDate}T00:00:00`).getTime()
    const oldest = view.messages[0]
    if (
      oldest &&
      oldest.sentAt > start &&
      view.hasOlderMessages &&
      (focusDate === BEGINNING_DATE || dateTries.current < MAX_DATE_PAGES)
    ) {
      if (!loadOlder.isPending) {
        dateTries.current += 1
        loadOlder.mutate()
      }
      return
    }
    dateTries.current = 0
    const target =
      view.messages.find(message => message.sentAt >= start) ??
      view.messages.at(-1)
    setSearchParams(target ? { event: target.id } : {}, { replace: true })
  }, [focusDate, view, loadOlder.isPending, loadOlder.mutate, setSearchParams])

  // A wheel or touch at the very top, or on a list that does not scroll,
  // fires no scroll event: ask for the next page here
  const canLoadOlder = Boolean(view?.hasOlderMessages) && !loadOlder.isPending
  useEffect(() => {
    const element = scroller.current
    if (!element || !canLoadOlder) return
    const atTop = (): void => {
      if (element.scrollTop <= 0) loadOlder.mutate()
    }
    const onKey = (event: KeyboardEvent): void => {
      if (SCROLL_KEYS.has(event.key)) atTop()
    }
    // Nothing to scroll: the first page does not fill the timeline
    if (element.scrollHeight <= element.clientHeight) loadOlder.mutate()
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
    isAway: leftAtId !== null,
    newBelow,
    onScroll: isAtBottom => {
      // Only a change re-renders: the scroll fires on every frame
      setLeftAtId(current =>
        isAtBottom ? null : (current ?? (lastId || null))
      )
      // Read 80 % of the way up: the next page comes before the top
      const element = scroller.current
      if (
        element &&
        Date.now() - movedByReaderAt.current < READER_SCROLL_MS &&
        view?.hasOlderMessages &&
        !loadOlder.isPending &&
        element.scrollTop <
          (element.scrollHeight - element.clientHeight) *
            (1 - OLDER_AT_SCROLLED)
      ) {
        loadOlder.mutate()
      }
    }
  }
}
