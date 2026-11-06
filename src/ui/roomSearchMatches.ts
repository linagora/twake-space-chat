import { useSyncExternalStore } from 'react'

/**
 * The messages a search of the room found, newest first, shared by the
 * search of the info panel and the bar under the header of the room.
 */
export interface RoomSearchMatches {
  query: string
  messageIds: readonly string[]
}

// Kept out of the query cache: a sync refreshes the queries, not this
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
