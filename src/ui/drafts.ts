import { useSyncExternalStore } from 'react'

const PREFIX = 'twake-chat.draft:'

/**
 * What the user started to write and did not send, per conversation (a
 * room, or a thread: `roomId` then `threadId`). In the storage of the tab
 * (D16), never in `localStorage`: the text of an encrypted room must not
 * outlive the session on the disk.
 */
const listeners = new Set<() => void>()
let version = 0

function storage(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage
  } catch {
    return null
  }
}

export function draftKey(roomId: string, threadId?: string | null): string {
  return threadId ? `${roomId}|${threadId}` : roomId
}

export function readDraft(key: string): string {
  return storage()?.getItem(PREFIX + key) ?? ''
}

/** An empty or blank text forgets the draft. */
export function saveDraft(key: string, text: string): void {
  const store = storage()
  if (!store) return
  const before = store.getItem(PREFIX + key) ?? ''
  try {
    if (text.trim() === '') store.removeItem(PREFIX + key)
    else store.setItem(PREFIX + key, text)
  } catch {
    // A full storage only loses the draft
  }
  // The room list shows « Draft »: tell it when one appears or goes
  if ((before.trim() === '') !== (text.trim() === '')) {
    version += 1
    listeners.forEach(listener => {
      listener()
    })
  }
}

/** Forgets every draft: at sign-out. */
export function clearDrafts(store: Pick<Storage, 'removeItem'>): void {
  Object.keys(store)
    .filter(key => key.startsWith(PREFIX))
    .forEach(key => {
      store.removeItem(key)
    })
}

/** Re-renders when a conversation gains or loses its draft. */
export function useDraftsVersion(): number {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    () => version
  )
}
