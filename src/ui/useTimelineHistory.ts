import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLocation, useSearchParams } from 'react-router'

import { type ChatView } from '@/application/useCases/fetchChatView'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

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
  scroller
}: {
  roomId: string
  view: ChatView | null | undefined
  /** The message a link points to (`?event=`): scrolled to. */
  focusEventId: string | null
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
} {
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [, setSearchParams] = useSearchParams()
  const atBottom = useRef(true)
  // When the reader last moved the page themself: only their own scrolling
  // asks for older messages, never the reader put back where they were
  // after a page (which moved the timeline again, D19)
  const movedByReaderAt = useRef(0)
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
  const stickToBottom = (): void => {
    atBottom.current = true
    const element = scroller.current
    if (element) element.scrollTop = element.scrollHeight
  }
  // Stay at the bottom while new messages arrive, unless the user scrolled up
  useEffect(() => {
    if (atBottom.current) stickToBottom()
  }, [messages.length, lastId])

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
        // Keep the reader where they were
        element.scrollTop = element.scrollHeight - before
      })
    }
  })

  // A linked message out of what is loaded: read the history back to it.
  // Each link counts, even to the message already linked (a pinned message
  // pressed again after the reader went down)
  const { key: linkKey } = useLocation()
  const focusTries = useRef(0)
  const isFocusLoaded = focusEventId
    ? messages.some(message => message.id === focusEventId)
    : false
  useEffect(() => {
    focusTries.current = 0
    focusTarget.current = null
  }, [focusEventId, linkKey])
  useEffect(() => {
    if (!focusEventId) return
    if (isFocusLoaded) {
      atBottom.current = false
      document
        .getElementById(`message-${focusEventId}`)
        ?.scrollIntoView({ block: 'center' })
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
    linkKey,
    isFocusLoaded,
    view?.hasOlderMessages,
    loadOlder.isPending,
    loadOlder.mutate
  ])

  // « Go to a date »: read the history back to that day, then show its
  // first message as a linked one (`?event=`)
  const [searchParams] = useSearchParams()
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
