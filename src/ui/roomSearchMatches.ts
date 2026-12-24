import { useSyncExternalStore } from 'react'

import { type MessagePage } from './useShowMore'

export interface RoomSearchMatches {
  query: string
  messageIds: readonly string[]
  /** The server holds further matches: the total is not known. */
  hasMore?: boolean
}

const stored = new Map<string, RoomSearchMatches>()
const listeners = new Set<() => void>()
const key = (accountKey: string, roomId: string): string =>
  `${accountKey}\n${roomId}`

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useRoomSearchMatches(
  accountKey: string,
  roomId: string
): RoomSearchMatches | null {
  return useSyncExternalStore(
    subscribe,
    () => stored.get(key(accountKey, roomId)) ?? null
  )
}

export function setRoomSearchMatches(
  accountKey: string,
  roomId: string,
  matches: RoomSearchMatches | null
): void {
  if (matches) stored.set(key(accountKey, roomId), matches)
  else stored.delete(key(accountKey, roomId))
  listeners.forEach(listener => {
    listener()
  })
}

export function highlightFound(
  accountKey: string,
  roomId: string,
  query: string,
  { messages, next }: MessagePage
): void {
  setRoomSearchMatches(
    accountKey,
    roomId,
    messages.length === 0
      ? null
      : {
          query,
          messageIds: messages.map(message => message.messageId),
          ...(next !== null && { hasMore: true })
        }
  )
}
