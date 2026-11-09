import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject
} from 'react'

import { isEmbedded } from '@/app/embedSignIn'
import { type ReadOnScreen } from '@/application/useCases/markRoomAsRead'
import {
  countsAsUnread,
  findFirstUnreadId,
  type Message
} from '@/domain/message'
import { MAIN_TIMELINE } from '@/domain/readState'

/** What says the user is there. */
const USE_EVENTS = [
  'pointermove',
  'pointerdown',
  'wheel',
  'keydown',
  'touchstart'
] as const
const STILL_THERE_MS = 30_000
/** After a scroll or a new message, once the timeline is placed. */
const SETTLED_MS = 200
/** Before the same read again, once refused: a use comes with every move. */
const RETRY_MS = 30_000

let lastUse = Number.NEGATIVE_INFINITY
let place = ''

/**
 * Whether the user is there to read: the page visible, used a moment ago, and
 * with the focus. In the frame of Twake Space the focus is often in the page of
 * Space, which a frame cannot see (D474): the use alone counts. Alone, a move
 * does not: a pointer may rest on a window left behind.
 */
export const isUserThere = (): boolean =>
  document.visibilityState === 'visible' &&
  Date.now() - lastUse < STILL_THERE_MS &&
  (document.hasFocus() || isEmbedded())

// One set of listeners for every timeline open: a room and its threads
const listeners = new Set<() => void>()
const notify = (): void => {
  listeners.forEach(listener => {
    listener()
  })
}

const onUse = (event: Event): void => {
  if ('screenX' in event && 'screenY' in event) {
    // A page moving under a pointer at rest may report a move, as Element
    // guards against: a new message is no sign of the user
    const here = `${String(event.screenX)}:${String(event.screenY)}`
    if (event.type === 'pointermove' && here === place) return
    place = here
  }
  lastUse = Date.now()
  notify()
}
// The user arrives by the focus, with no other event: a link, a notification
const onFocus = (): void => {
  lastUse = Date.now()
  notify()
}
const onVisibility = (): void => {
  if (document.visibilityState === 'visible' && document.hasFocus()) {
    lastUse = Date.now()
  }
  notify()
}
const endUse = (): void => {
  lastUse = Number.NEGATIVE_INFINITY
  notify()
}
// Off to another tab of Space: the frame stays mounted, and visible to
// itself. A finger or a pen always leaves: it counts until the delay ends
const onLeave = (event: PointerEvent): void => {
  if (isEmbedded() && event.pointerType === 'mouse') endUse()
}

function listen(): void {
  document.documentElement.addEventListener('pointerleave', onLeave)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', endUse)
  USE_EVENTS.forEach(type => {
    window.addEventListener(type, onUse, { capture: true, passive: true })
  })
}

function stopListening(): void {
  document.documentElement.removeEventListener('pointerleave', onLeave)
  document.removeEventListener('visibilitychange', onVisibility)
  window.removeEventListener('focus', onFocus)
  window.removeEventListener('blur', endUse)
  USE_EVENTS.forEach(type => {
    window.removeEventListener(type, onUse, { capture: true })
  })
}

/**
 * Calls `listener` whenever `isUserThere` may have changed. Unlike the
 * timeline's own subscription, it never counts as a use: the automatic
 * translation (Dxxx) subscribes as a message comes on screen, which is no
 * sign of the user. Used by: MessageTranslation.
 */
export function subscribeUserThere(listener: () => void): () => void {
  if (listeners.size === 0) listen()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stopListening()
  }
}

function subscribe(listener: () => void): () => void {
  // A room that opens with the focus was just asked for
  if (document.hasFocus()) lastUse = Date.now()
  return subscribeUserThere(listener)
}

// ponytail: no timer at the end of the delay. Any new message renders, and a
// render reads `isUserThere` again

/**
 * Something else at this height of the timeline: a dialog, a thread over the
 * whole phone, a call window. A thread window takes the right of the timeline
 * and leaves it read: the middle and the left quarter must both be taken. Out of
 * reach: a dialog of the overlay of Twake Space, in another document.
 */
function isCoveredAt(scroller: HTMLElement, box: DOMRect, y: number): boolean {
  return [box.left + box.width / 2, box.left + box.width / 4].every(x => {
    const hit = document.elementFromPoint(x, y)
    return hit !== null && !scroller.contains(hit)
  })
}

/** Fully above the bottom of the timeline, and its foot is not hidden. */
function isOnScreen(id: string, scroller: HTMLElement, box: DOMRect): boolean {
  const element = document.getElementById(`message-${id}`)
  if (element === null || !scroller.contains(element)) return false
  const { bottom } = element.getBoundingClientRect()
  return bottom <= box.bottom + 1 && !isCoveredAt(scroller, box, bottom - 1)
}

interface ShownNow {
  orderedIds: string[]
  /** The last message of others fully on screen, as Element's. */
  shownId: string | null
  isAtEnd: boolean
}

/** What the timeline shows, when it is laid out, in view, and has messages. */
function readShown(
  messages: readonly Message[] | undefined,
  element: HTMLElement | null
): ShownNow | null {
  if (!messages || !element || element.clientHeight === 0) return null
  const box = element.getBoundingClientRect()
  if (isCoveredAt(element, box, box.top + box.height / 2)) return null
  const orderedIds = messages.filter(countsAsUnread).map(m => m.id)
  const last = messages.at(-1)
  return {
    orderedIds,
    shownId: orderedIds.findLast(id => isOnScreen(id, element, box)) ?? null,
    isAtEnd: last === undefined || isOnScreen(last.id, element, box)
  }
}

interface NewSince {
  roomId: string
  messageId: string | null
}

const messageIn = (since: NewSince | null, roomId: string): string | null =>
  since?.roomId === roomId ? since.messageId : null

/** The same object when nothing moved: no render for it. */
const movedTo = (current: NewSince | null, next: NewSince): NewSince =>
  current?.roomId === next.roomId && current.messageId === next.messageId
    ? current
    : next

function useSeparator(
  roomId: string,
  unread: number,
  messages: readonly Message[] | undefined,
  isThere: boolean,
  seenLastId: RefObject<string | undefined>
): string | null {
  const [newSince, setNewSince] = useState<NewSince | null>(null)
  useEffect(() => {
    if (!messages || unread === 0) return
    const next = { roomId, messageId: findFirstUnreadId(messages, unread) }
    if (isThere) {
      setNewSince(current => (current?.roomId === roomId ? current : next))
    } else if (messages.at(-1)?.id !== seenLastId.current) {
      // What came during the absence; a room marked unread by hand has nothing
      setNewSince(current => movedTo(current, next))
    }
  }, [roomId, unread, messages, isThere, seenLastId])
  return messageIn(newSince, roomId)
}

/** A refusal asks again at the next change, or after `RETRY_MS`. */
async function sendOnce(
  asked: RefObject<string | null>,
  key: string,
  refused: RefObject<number>,
  send: () => Promise<{ readonly ok: boolean }>
): Promise<boolean> {
  const { ok } = await send().catch(() => ({ ok: false }))
  if (!ok && asked.current === key) refused.current = Date.now()
  return ok
}

/**
 * What this timeline asks, to ask it once; the count may come after the
 * messages, and asks again. Null with nothing to ask: nothing shown, off the end.
 */
function keyToAsk(
  { shownId, isAtEnd }: ShownNow,
  unread: number,
  isOpening: boolean
): string | null {
  if (shownId === null && !isAtEnd && !isOpening) return null
  return `${String(shownId)}:${String(isAtEnd)}:${String(unread)}`
}

/** Something new, or the same once refused long enough ago. */
function canAsk(key: string, asked: string | null, refusedAt: number): boolean {
  return key !== asked || Date.now() - refusedAt >= RETRY_MS
}

/** Runs the latest `action` once things have stopped moving. */
function useSettled(action: () => void): () => void {
  const latest = useRef(action)
  latest.current = action
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    []
  )
  return useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      latest.current()
    }, SETTLED_MS)
  }, [])
}

/** On the document: the timeline may come after this hook, with its messages. */
function useScrollOf(
  scroller: RefObject<HTMLElement | null>,
  onScroll: () => void
): void {
  useEffect(() => {
    const listener = (event: Event): void => {
      if (event.target === scroller.current) onScroll()
    }
    document.addEventListener('scroll', listener, {
      capture: true,
      passive: true
    })
    return () => {
      document.removeEventListener('scroll', listener, { capture: true })
    }
  }, [scroller, onScroll])
}

/** Sends what the timeline shows, once it is placed. */
function useReadShown(
  shown: Parameters<typeof useReadOnScreen>[0] & { threadId: string },
  isThere: boolean,
  seenLastId: RefObject<string | undefined>
): void {
  const { roomId, threadId, unread, messages, scroller, read } = shown
  const asked = useRef<string | null>(null)
  const isOpening = useRef(true)
  const refused = useRef(Number.POSITIVE_INFINITY)
  const readNow = (): void => {
    if (!isUserThere()) return
    const timeline = readShown(messages, scroller.current)
    if (!timeline) return
    seenLastId.current = messages?.at(-1)?.id
    const key = keyToAsk(timeline, unread, isOpening.current)
    if (key === null || !canAsk(key, asked.current, refused.current)) return
    asked.current = key
    refused.current = Number.POSITIVE_INFINITY
    const send = async (): Promise<void> => {
      const isSent = await sendOnce(asked, key, refused, () =>
        read(roomId, { threadId, ...timeline, isOpening: isOpening.current })
      )
      if (isSent) isOpening.current = false
    }
    void send()
  }
  const settle = useSettled(readNow)

  useEffect(() => {
    if (messages && isThere) settle()
  }, [settle, messages, unread, isThere])
  // A use may show what was hidden or covered: a thread unfolded, a call ended
  useEffect(() => subscribe(settle), [settle])

  useScrollOf(scroller, settle)
}

/**
 * Reads a timeline up to what it shows, while the user is there: a window or a
 * tab left behind, a walk away or a scroll up tell the others nothing, and keep
 * the unread count for the return. Answers the message the « New messages »
 * separator goes over: what was unread as the room opened, or what came during
 * the last absence.
 */
export function useReadOnScreen(shown: {
  roomId: string
  /** The thread this timeline shows; the main timeline without one. */
  threadId?: string
  /** What the room counts: asked again as it changes, for the separator. */
  unread: number
  /** Undefined until the messages are in. */
  messages: readonly Message[] | undefined
  scroller: RefObject<HTMLElement | null>
  read: ReadOnScreen
}): string | null {
  const isThere = useSyncExternalStore(subscribe, isUserThere)
  const seenLastId = useRef<string | undefined>(undefined)
  useReadShown(
    { ...shown, threadId: shown.threadId ?? MAIN_TIMELINE },
    isThere,
    seenLastId
  )
  return useSeparator(
    shown.roomId,
    shown.unread,
    shown.messages,
    isThere,
    seenLastId
  )
}

/**
 * A room that shows no timeline, the card of a space, is read whole by being
 * opened: nothing else ever could, and its row would stay unread for good.
 */
export function useReadLanding(
  isLanding: boolean,
  roomId: string,
  unread: number,
  markRoomAsRead: (roomId: string, input: 'pointer') => unknown
): void {
  const isThere = useSyncExternalStore(subscribe, isUserThere)
  useEffect(() => {
    if (isLanding && unread > 0 && isThere)
      void markRoomAsRead(roomId, 'pointer')
  }, [isLanding, roomId, unread, isThere, markRoomAsRead])
}
