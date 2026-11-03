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
  const onUse = (): void => {
    lastUse = Date.now()
    clearTimeout(expiry)
    expiry = setTimeout(listener, STILL_THERE_MS)
    listener()
  }
  const uses = isEmbedded() ? USE_EVENTS : []
  document.addEventListener('visibilitychange', listener)
  window.addEventListener('focus', listener)
  window.addEventListener('blur', listener)
  uses.forEach(type => {
    window.addEventListener(type, onUse, { capture: true, passive: true })
  })
  return () => {
    clearTimeout(expiry)
    document.removeEventListener('visibilitychange', listener)
    window.removeEventListener('focus', listener)
    window.removeEventListener('blur', listener)
    uses.forEach(type => {
      window.removeEventListener(type, onUse, { capture: true })
    })
  }
}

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
  markRoomAsRead: (roomId: string, input: 'pointer') => unknown
}): string | null {
  const isThere = useSyncExternalStore(subscribe, isUserThere)
  const lastMarked = useRef('')
  const [newSince, setNewSince] = useState<{
    roomId: string
    messageId: string | null
  } | null>(null)

  useEffect(() => {
    if (!messages || unread === 0) return
    const firstUnread = {
      roomId,
      messageId: findFirstUnreadId(messages, unread)
    }
    if (!isThere) {
      setNewSince(firstUnread)
      return
    }
    const key = `${lastId}:${String(unread)}`
    if (lastMarked.current === key) return
    lastMarked.current = key
    setNewSince(current => (current?.roomId === roomId ? current : firstUnread))
    void markRoomAsRead(roomId, 'pointer')
  }, [markRoomAsRead, roomId, lastId, unread, messages, isThere])

  return newSince?.roomId === roomId ? newSince.messageId : null
}
