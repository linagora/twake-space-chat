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
  atBottomRef: RefObject<boolean>
  placeRef: RefObject<PlacedMessage | null>
}

export function useTimelinePlace({
  roomId,
  messages,
  isHidden,
  isUnreadKnown,
  focusEventId,
  firstUnreadId,
  ...refs
}: PlaceRefs & {
  roomId: string
  messages: readonly Message[]
  isHidden: boolean
  isUnreadKnown: boolean
  focusEventId: string | null
  firstUnreadId: string | null
}): {
  toBottom: () => void
  leave: () => void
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

function keepPlace({ scroller, atBottomRef, placeRef }: PlaceRefs): void {
  const kept = placeRef.current
  const element = scroller.current
  if (kept && element && !atBottomRef.current) {
    placeMessage(element, kept.messageId, kept.offset)
  }
}

export function lastIdOf(messages: readonly Message[]): string {
  return messages.at(-1)?.id ?? ''
}

function isLaidOut(element: HTMLElement | null): element is HTMLElement {
  return element !== null && element.clientHeight > 0
}

function useOpening({
  roomId,
  messages,
  isHidden,
  isUnreadKnown,
  focusEventId,
  firstUnreadId,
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
  putBack: PutBack
}): () => void {
  const opened = useRef(false)
  const leave = useCallback((): void => {
    const element = scroller.current
    if (!opened.current || !isLaidOut(element)) return
    savePosition(roomId, positionOf(element, atBottomRef.current))
  }, [roomId, scroller, atBottomRef])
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
    openAt(element, opening, putBack)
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
  return leave
}

function positionOf(element: HTMLElement, isAtBottom: boolean): SavedPosition {
  return isAtBottom ? 'bottom' : (readPosition(element) ?? 'bottom')
}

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
