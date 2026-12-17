import { useSyncExternalStore } from 'react'

import { readStringList, writeStringList } from '../storedList'

const declinedKey = (userId: string): string =>
  `twake-chat.declined-calls:${userId}`

function readDeclined(userId: string): string[] {
  return readStringList(localStorage, declinedKey(userId))
}

function readStored(userId: string): string | null | undefined {
  try {
    return localStorage.getItem(declinedKey(userId))
  } catch {
    return undefined
  }
}

const declinedRooms = new Map<
  string,
  { stored: string | null | undefined; rooms: readonly string[] }
>()
const declinedListeners = new Set<() => void>()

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

function subscribeDeclined(onChange: () => void): () => void {
  declinedListeners.add(onChange)
  window.addEventListener('storage', onChange)
  return () => {
    declinedListeners.delete(onChange)
    window.removeEventListener('storage', onChange)
  }
}

export function saveDeclined(userId: string, roomIds: readonly string[]): void {
  writeStringList(localStorage, declinedKey(userId), roomIds)
  declinedRooms.set(userId, { stored: readStored(userId), rooms: roomIds })
  declinedListeners.forEach(onChange => {
    onChange()
  })
}

export function useDeclined(userId: string): readonly string[] {
  return useSyncExternalStore(subscribeDeclined, () => declinedSnapshot(userId))
}
