import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type RefObject
} from 'react'

import { type Message } from '@/domain/message'
import { moveToBottom } from '@/ds/Timeline/Timeline'

import {
  chooseOpening,
  placeMessage,
  readPosition,
  savedPosition,
  savePosition,
  unreadOffset,
  type Opening,
  type PlacedMessage,
  type SavedPosition
} from './scrollMemory'

type PutBack = (messageId: string, offset: number) => void

interface PlaceRefs {
  scroller: RefObject<HTMLDivElement | null>
  /** Whether the reader is at the bottom. */
  atBottomRef: RefObject<boolean>
  /** The message put back at its place, until the reader moves. */
  placeRef: RefObject<PlacedMessage | null>
}

/**
 * Where the reader is in the message list: at the bottom while messages
 * arrive, put back where they left the room (or at its first unread) as it
 * opens, and where they were when the list comes back after a thread.
 *
 * How it works: the refs are the main session's (useTimelineHistory) and
 * are read and written in Effects and handlers only, never during render.
 * An Effect keeps the bottom when a message arrives; `useOpening` places
 * the reader once the list is laid out; a message put back is kept in
 * `placeRef` and placed again by `keepPlace` while images above it load
 * and change the heights (D83).
 *
 * Used by: useTimelineHistory.
 */
export function useTimelinePlace({
  roomId,
  messages,
  isHidden,
  isUnreadKnown,
  focusEventId,
  firstUnreadId,
  hasScrolledFirst = false,
  ...refs
}: PlaceRefs & {
  roomId: string
  messages: readonly Message[]
  isHidden: boolean
  isUnreadKnown: boolean
  focusEventId: string | null
  firstUnreadId: string | null
  /** The reader scrolled before the room could place them: left there. */
  hasScrolledFirst?: boolean
}): {
  /** Down to the last message; the next ones to arrive follow. */
  toBottom: () => void
  /** Notes where the reader is, before the list is put away. */
  leave: () => void
  /** Keeps the message the reader was on where it was while heights change. */
  keepPlace: () => void
} {
  const { scroller, atBottomRef, placeRef } = refs
  const lastId = lastIdOf(messages)
  const toBottom = useCallback((): void => {
    placeRef.current = null
    const element = scroller.current
    if (element) moveToBottom(element, atBottomRef)
    else atBottomRef.current = true
  }, [scroller, atBottomRef, placeRef])
  // Stay at the bottom while new messages arrive, unless the user scrolled
  // up. Before the opening: a room opened at its first unread stays there
  useEffect(() => {
    if (atBottomRef.current) toBottom()
  }, [messages.length, lastId, toBottom, atBottomRef])

  const putBack = useCallback(
    (messageId: string, offset: number): void => {
      const element = scroller.current
      if (!element) return
      atBottomRef.current = false
      placeRef.current = { messageId, offset }
      placeMessage(element, messageId, offset)
    },
    [scroller, atBottomRef, placeRef]
  )
  const leave = useOpening({
    roomId,
    messages,
    isHidden,
    isUnreadKnown,
    focusEventId,
    firstUnreadId,
    hasScrolledFirst,
    scroller,
    atBottomRef,
    putBack
  })
  useShownAgain({ roomId, isHidden, putBack, toBottom })
  return {
    toBottom,
    leave,
    keepPlace: () => {
      keepPlace(refs)
    }
  }
}

/**
 * Places the message put back again where it was, while the images and
 * videos above it load (ChatPane passes it to the Timeline as `onResize`);
 * nothing once the reader moved or went to the bottom.
 */
function keepPlace({ scroller, atBottomRef, placeRef }: PlaceRefs): void {
  const kept = placeRef.current
  const element = scroller.current
  if (kept && element && !atBottomRef.current) {
    placeMessage(element, kept.messageId, kept.offset)
  }
}

/** The id of the last message, empty when there is none. */
export function lastIdOf(messages: readonly Message[]): string {
  return messages.at(-1)?.id ?? ''
}

/** The list is in the page and laid out: a list put away has no height. */
function isLaidOut(element: HTMLElement | null): element is HTMLElement {
  return element !== null && element.clientHeight > 0
}

/**
 * Opens the room where the reader left it, else at the first unread, else
 * at the bottom (a link, `?event=`, has its own Effect in useLinkJump), once
 * the list is laid out and the room says what is unread; keeps where the
 * reader is when they leave (in memory, `savePosition`).
 *
 * @returns `leave`, which notes where the reader is.
 */
function useOpening({
  roomId,
  messages,
  isHidden,
  isUnreadKnown,
  focusEventId,
  firstUnreadId,
  hasScrolledFirst,
  scroller,
  atBottomRef,
  putBack
}: Omit<PlaceRefs, 'placeRef'> & {
  roomId: string
  messages: readonly Message[]
  isHidden: boolean
  isUnreadKnown: boolean
  focusEventId: string | null
  firstUnreadId: string | null
  hasScrolledFirst: boolean
  putBack: PutBack
}): () => void {
  const opened = useRef(false)
  const leave = useCallback((): void => {
    const element = scroller.current
    if (!opened.current || !isLaidOut(element)) return
    savePosition(roomId, positionOf(element, atBottomRef.current))
  }, [roomId, scroller, atBottomRef])
  // Layout: the list is still in the page, which a passive cleanup no
  // longer finds
  useLayoutEffect(() => leave, [leave])

  useEffect(() => {
    const element = scroller.current
    if (opened.current || isHidden || !isUnreadKnown) return
    if (!isLaidOut(element) || messages.length === 0) return
    opened.current = true
    const opening = chooseOpening({
      focusEventId,
      saved: savedPosition(roomId),
      firstUnreadId,
      isLoaded: id => messages.some(message => message.id === id)
    })
    if (!hasScrolledFirst) openAt(element, opening, putBack)
    // `opened` makes it run once; the rest only follows the render
  }, [
    messages,
    isHidden,
    isUnreadKnown,
    focusEventId,
    firstUnreadId,
    hasScrolledFirst,
    roomId,
    scroller,
    putBack
  ])
  return leave
}

/** Where the reader is: the bottom, else the first message in view. */
function positionOf(element: HTMLElement, isAtBottom: boolean): SavedPosition {
  return isAtBottom ? 'bottom' : (readPosition(element) ?? 'bottom')
}

/** Puts the reader at the place a room opens at; the bottom is already there. */
function openAt(
  element: HTMLElement,
  opening: Opening,
  putBack: PutBack
): void {
  if (opening.kind === 'anchor') {
    putBack(opening.messageId, opening.offset)
  } else if (opening.kind === 'unread') {
    const offset = unreadOffset(element, opening.messageId)
    if (offset !== null) putBack(opening.messageId, offset)
  }
}

/** A list shown again after a thread: back to where it was put away. */
function useShownAgain({
  roomId,
  isHidden,
  putBack,
  toBottom
}: {
  roomId: string
  isHidden: boolean
  putBack: PutBack
  toBottom: () => void
}): void {
  const wasHidden = useRef(isHidden)
  useLayoutEffect(() => {
    if (wasHidden.current && !isHidden) {
      const saved = savedPosition(roomId)
      if (saved === 'bottom' || !saved) toBottom()
      else putBack(saved.messageId, saved.offset)
    }
    wasHidden.current = isHidden
  }, [isHidden, roomId, putBack, toBottom])
}
