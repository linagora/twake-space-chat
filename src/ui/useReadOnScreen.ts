import { useEffect, useRef, useState, useSyncExternalStore } from 'react'

import { isEmbedded } from '@/app/embedSignIn'
import { findFirstUnreadId, type Message } from '@/domain/message'

/** What says the user is using the frame of Twake Space. */
const USE_EVENTS = [
  'pointermove',
  'pointerdown',
  'wheel',
  'keydown',
  'touchstart'
] as const
const STILL_THERE_MS = 30_000

let lastUse = Number.NEGATIVE_INFINITY

/**
 * Whether the user is there to read. In the frame of Twake Space the focus is
 * often in the page of Space, which a frame cannot see (D474): using the frame
 * counts too. Alone, a move does not: a pointer may rest on a window left
 * behind.
 */
const isUserThere = (): boolean =>
  document.visibilityState === 'visible' &&
  (document.hasFocus() ||
    (isEmbedded() && Date.now() - lastUse < STILL_THERE_MS))

function subscribe(listener: () => void): () => void {
  let expiry: ReturnType<typeof setTimeout> | undefined
  let place = ''
  const onUse = (event: Event): void => {
    if ('screenX' in event && 'screenY' in event) {
      // A page moving under a pointer at rest may report a move, as Element
      // guards against: a new message is no sign of the user
      const here = `${String(event.screenX)}:${String(event.screenY)}`
      if (event.type === 'pointermove' && here === place) return
      place = here
    }
    lastUse = Date.now()
    clearTimeout(expiry)
    expiry = setTimeout(listener, STILL_THERE_MS)
    listener()
  }
  // Off to another tab of Space: the frame stays mounted, and visible to
  // itself. A finger or a pen always leaves: it counts until the delay ends
  const onLeave = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return
    lastUse = Number.NEGATIVE_INFINITY
    clearTimeout(expiry)
    listener()
  }
  const isFrame = isEmbedded()
  const uses = isFrame ? USE_EVENTS : []
  if (isFrame) {
    document.documentElement.addEventListener('pointerleave', onLeave)
  }
  document.addEventListener('visibilitychange', listener)
  window.addEventListener('focus', listener)
  window.addEventListener('blur', listener)
  uses.forEach(type => {
    window.addEventListener(type, onUse, { capture: true, passive: true })
  })
  return () => {
    clearTimeout(expiry)
    document.documentElement.removeEventListener('pointerleave', onLeave)
    document.removeEventListener('visibilitychange', listener)
    window.removeEventListener('focus', listener)
    window.removeEventListener('blur', listener)
    uses.forEach(type => {
      window.removeEventListener(type, onUse, { capture: true })
    })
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

/**
 * Reads the open room while the user is there, once per new message: a window
 * or a tab left behind tells the others nothing, and keeps its unread count
 * for the user's return. Answers the message the « New messages » separator
 * goes over: what was unread as the room opened, or what came during the last
 * absence.
 */
export function useReadOnScreen({
  roomId,
  lastId,
  unread,
  messages,
  markRoomAsRead
}: {
  roomId: string
  lastId: string
  unread: number
  /** Undefined until the messages are in. */
  messages: readonly Message[] | undefined
  markRoomAsRead: (
    roomId: string,
    input: 'pointer'
  ) => Promise<{ readonly ok: boolean }>
}): string | null {
  const isThere = useSyncExternalStore(subscribe, isUserThere)
  const lastMarked = useRef('')
  const [newSince, setNewSince] = useState<NewSince | null>(null)

  useEffect(() => {
    if (!messages || unread === 0) return
    const key = `${lastId}:${String(unread)}`
    const isNew = lastMarked.current !== key
    const next = {
      roomId,
      messageId: findFirstUnreadId(messages, unread)
    }
    if (!isThere) {
      // What came during the absence; a room marked unread by hand has nothing
      if (isNew) setNewSince(current => movedTo(current, next))
      return
    }
    if (!isNew) return
    lastMarked.current = key
    setNewSince(current => (current?.roomId === roomId ? current : next))
    const read = async (): Promise<void> => {
      const { ok } = await markRoomAsRead(roomId, 'pointer').catch(() => ({
        ok: false
      }))
      // Tried again at the next change of the timeline or return of the user
      if (!ok && lastMarked.current === key) lastMarked.current = ''
    }
    void read()
  }, [markRoomAsRead, roomId, lastId, unread, messages, isThere])

  return messageIn(newSince, roomId)
}
