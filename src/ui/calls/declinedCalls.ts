import { useSyncExternalStore } from 'react'

import { readStringList, writeStringList } from '../storedList'

// One list per account: a room two accounts share rings for each
const declinedKey = (userId: string): string =>
  `twake-chat.declined-calls:${userId}`

/**
 * The rooms whose ring the user declined, until the call ends: shared by the
 * tabs and the frames of Twake Space, which all stop ringing at once.
 */
function readDeclined(userId: string): string[] {
  return readStringList(localStorage, declinedKey(userId))
}

/** What the storage holds, undefined when it cannot be read. */
function readStored(userId: string): string | null | undefined {
  try {
    return localStorage.getItem(declinedKey(userId))
  } catch {
    return undefined
  }
}

// One list per account for the whole page, the banner and useIsRinging alike,
// with the stored text it was read from: the same array while that text stays
// (useSyncExternalStore re-renders on a new one), and the page keeps a decline
// its storage refused (only a reload rings again then)
const declinedRooms = new Map<
  string,
  { stored: string | null | undefined; rooms: readonly string[] }
>()
const declinedListeners = new Set<() => void>()

/**
 * The declined rooms of an account as the page knows them now.
 *
 * Reads the storage and keeps the same array while its text stays, so that
 * useSyncExternalStore sees no change. Used by `useDeclined` and by the
 * answer of `IncomingCallBanner`, which reads it after an await.
 */
export function declinedSnapshot(userId: string): readonly string[] {
  const stored = readStored(userId)
  const kept = declinedRooms.get(userId)
  if (kept && (stored === undefined || stored === kept.stored)) {
    return kept.rooms
  }
  const rooms = stored === undefined ? [] : readDeclined(userId)
  declinedRooms.set(userId, { stored, rooms })
  return rooms
}

// This tab is told by the write, the others by the storage event; the
// snapshot ignores the events of other keys
function subscribeDeclined(onChange: () => void): () => void {
  declinedListeners.add(onChange)
  window.addEventListener('storage', onChange)
  return () => {
    declinedListeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

/**
 * Replaces the declined rooms of an account.
 *
 * Writes the storage (the other tabs learn it by its storage event), keeps the
 * list in memory when the storage refuses it, and tells the components of this
 * tab. Used by `IncomingCallBanner` (decline, answer, rooms whose call ended).
 */
export function saveDeclined(userId: string, roomIds: readonly string[]): void {
  writeStringList(localStorage, declinedKey(userId), roomIds)
  declinedRooms.set(userId, { stored: readStored(userId), rooms: roomIds })
  declinedListeners.forEach(onChange => {
    onChange()
  })
}

/**
 * The rooms declined by the user, the same reading in every component of
 * the page: subscribes with useSyncExternalStore to the writes of this tab
 * and to the storage events of the others. Used by `IncomingCallBanner` and
 * `useIsRinging`.
 */
export function useDeclined(userId: string): readonly string[] {
  return useSyncExternalStore(subscribeDeclined, () => declinedSnapshot(userId))
}
