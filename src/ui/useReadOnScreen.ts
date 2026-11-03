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
import { findFirstUnreadId, type Message } from '@/domain/message'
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

let lastUse = Number.NEGATIVE_INFINITY
let place = ''

/**
 * Whether the user is there to read: the page visible, used a moment ago, and
 * with the focus. In the frame of Twake Space the focus is often in the page of
 * Space, which a frame cannot see (D474): the use alone counts. Alone, a move
 * does not: a pointer may rest on a window left behind.
 */
const isUserThere = (): boolean =>
  document.visibilityState === 'visible' &&
  Date.now() - lastUse < STILL_THERE_MS &&
  (document.hasFocus() || isEmbedded())

function subscribe(listener: () => void): () => void {
  const onUse = (event: Event): void => {
    if ('screenX' in event && 'screenY' in event) {
      // A page moving under a pointer at rest may report a move, as Element
      // guards against: a new message is no sign of the user
      const here = `${String(event.screenX)}:${String(event.screenY)}`
      if (event.type === 'pointermove' && here === place) return
      place = here
    }
    lastUse = Date.now()
    listener()
  }
  // The user arrives by the focus, with no other event: a link, a notification
  const onFocus = (): void => {
    lastUse = Date.now()
    listener()
  }
  const onVisibility = (): void => {
    if (document.visibilityState === 'visible' && document.hasFocus()) {
      lastUse = Date.now()
    }
    listener()
  }
  const endUse = (): void => {
    lastUse = Number.NEGATIVE_INFINITY
    listener()
  }
  // Off to another tab of Space: the frame stays mounted, and visible to
  // itself. A finger or a pen always leaves: it counts until the delay ends
  const onLeave = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse') endUse()
  }
  const root = document.documentElement
  if (isEmbedded()) root.addEventListener('pointerleave', onLeave)
  // A room that opens with the focus was just asked for
  if (document.hasFocus()) lastUse = Date.now()
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('focus', onFocus)
  window.addEventListener('blur', endUse)
  USE_EVENTS.forEach(type => {
    window.addEventListener(type, onUse, { capture: true, passive: true })
  })
  return () => {
    root.removeEventListener('pointerleave', onLeave)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('focus', onFocus)
    window.removeEventListener('blur', endUse)
    USE_EVENTS.forEach(type => {
      window.removeEventListener(type, onUse, { capture: true })
    })
  }
}

// ponytail: no timer at the end of the delay. Any new message renders, and a
// render reads `isUserThere` again

/**
 * The last of these messages whose whole height is on screen, as Element does
 * (`getLastDisplayedEventIndex`).
 */
function findLastOnScreen(
  ids: readonly string[],
  scroller: HTMLElement
): string | null {
  const bottom = scroller.getBoundingClientRect().bottom
  return (
    ids.findLast(id => {
      const element = document.getElementById(`message-${id}`)
      return (
        element !== null &&
        scroller.contains(element) &&
        element.getBoundingClientRect().bottom <= bottom + 1
      )
    }) ?? null
  )
}

/** What the timeline shows, when it is laid out and has messages. */
function readShown(
  messages: readonly Message[] | undefined,
  element: HTMLElement | null
): { orderedIds: string[]; shownId: string | null } | null {
  if (!messages || !element || element.clientHeight === 0) return null
  const orderedIds = messages.filter(m => !m.isOwn).map(m => m.id)
  return { orderedIds, shownId: findLastOnScreen(orderedIds, element) }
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

/** A refusal asks again at the next change of the timeline or return. */
async function sendOnce(
  asked: RefObject<string | null>,
  key: string,
  send: () => Promise<{ readonly ok: boolean }>
): Promise<void> {
  const { ok } = await send().catch(() => ({ ok: false }))
  if (!ok && asked.current === key) asked.current = null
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
  const readNow = (): void => {
    if (!isUserThere()) return
    const timeline = readShown(messages, scroller.current)
    if (!timeline) return
    seenLastId.current = messages?.at(-1)?.id
    const { orderedIds, shownId } = timeline
    if (unread === 0 || shownId === null) return
    // The count may come after the messages: it asks again
    const key = `${shownId}:${String(unread)}`
    if (key !== asked.current) {
      asked.current = key
      void sendOnce(asked, key, () =>
        read(roomId, { threadId, shownId, orderedIds })
      )
    }
  }
  const settle = useSettled(readNow)

  useEffect(() => {
    if (messages && isThere) settle()
  }, [settle, messages, unread, isThere])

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
  /** What the room counts unread: nothing is asked without it. */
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
