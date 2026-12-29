import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject
} from 'react'

import { isHosted, isTeamsTab } from '@/app/teamsTab'
import { type ReadOnScreen } from '@/application/useCases/markRoomAsRead'
import {
  countsAsUnread,
  findFirstUnreadId,
  type Message
} from '@/domain/message'
import { MAIN_TIMELINE } from '@/domain/readState'

const USE_EVENTS = [
  'pointermove',
  'pointerdown',
  'wheel',
  'keydown',
  'touchstart'
] as const
const STILL_THERE_MS = 30_000
const SETTLED_MS = 200
const RETRY_MS = 30_000

let lastUse = Number.NEGATIVE_INFINITY
let place = ''

export const isUserThere = (): boolean =>
  document.visibilityState === 'visible' &&
  Date.now() - lastUse < STILL_THERE_MS &&
  (document.hasFocus() || isHosted())

const listeners = new Set<() => void>()
const notify = (): void => {
  listeners.forEach(listener => {
    listener()
  })
}

const onUse = (event: Event): void => {
  if ('screenX' in event && 'screenY' in event) {
    const here = `${String(event.screenX)}:${String(event.screenY)}`
    if (event.type === 'pointermove' && here === place) return
    place = here
  }
  lastUse = Date.now()
  notify()
}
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
const onLeave = (event: PointerEvent): void => {
  if (isHosted() && event.pointerType === 'mouse') endUse()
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

export function subscribeUserThere(listener: () => void): () => void {
  if (listeners.size === 0) listen()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) stopListening()
  }
}

function subscribe(listener: () => void): () => void {
  // A click on a notification opens the tab and leaves the focus in Teams
  if (document.hasFocus() || isTeamsTab()) lastUse = Date.now()
  return subscribeUserThere(listener)
}

function isCoveredAt(scroller: HTMLElement, box: DOMRect, y: number): boolean {
  return [box.left + box.width / 2, box.left + box.width / 4].every(x => {
    const hit = document.elementFromPoint(x, y)
    return hit !== null && !scroller.contains(hit)
  })
}

function isOnScreen(id: string, scroller: HTMLElement, box: DOMRect): boolean {
  const element = document.getElementById(`message-${id}`)
  if (element === null || !scroller.contains(element)) return false
  const { bottom } = element.getBoundingClientRect()
  return bottom <= box.bottom + 1 && !isCoveredAt(scroller, box, bottom - 1)
}

interface ShownNow {
  orderedIds: string[]
  shownId: string | null
  isAtEnd: boolean
}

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
      setNewSince(current => movedTo(current, next))
    }
  }, [roomId, unread, messages, isThere, seenLastId])
  return messageIn(newSince, roomId)
}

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

function keyToAsk(
  { shownId, isAtEnd }: ShownNow,
  unread: number,
  isOpening: boolean
): string | null {
  if (shownId === null && !isAtEnd && !isOpening) return null
  return `${String(shownId)}:${String(isAtEnd)}:${String(unread)}`
}

function canAsk(key: string, asked: string | null, refusedAt: number): boolean {
  return key !== asked || Date.now() - refusedAt >= RETRY_MS
}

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
  useEffect(() => subscribe(settle), [settle])

  useScrollOf(scroller, settle)
}

export function useReadOnScreen(shown: {
  roomId: string
  threadId?: string
  unread: number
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
