import { useSyncExternalStore } from 'react'

import { type ComposerSuggestion } from '@/ds/Composer/types'

const PREFIX = 'twake-chat.draft:'

/**
 * What the user started to write and did not send, per conversation (a
 * room, or a thread: `roomId` then `threadId`). In the storage of the tab
 * (D16), never in `localStorage`: the text of an encrypted room must not
 * outlive the session on the disk.
 */
const listeners = new Set<() => void>()
let version = 0
// The account on screen: a room two accounts share keeps a draft for each
let account = ''

/** The account whose drafts the screens read and write. */
export function setDraftAccount(userId: string): void {
  account = userId
}

function itemKey(key: string): string {
  return `${PREFIX}${account}|${key}`
}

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
  return storage()?.getItem(itemKey(key)) ?? ''
}

const pickedKey = (key: string): string => `${itemKey(key)}#picked`

/** What was picked in the draft (« @ » or « # »), kept with its text. */
export function readDraftPicked(key: string): ComposerSuggestion[] {
  try {
    const raw = storage()?.getItem(pickedKey(key))
    return raw ? (JSON.parse(raw) as ComposerSuggestion[]) : []
  } catch {
    return []
  }
}

export function saveDraftPicked(
  key: string,
  picked: readonly ComposerSuggestion[]
): void {
  try {
    const kept = picked.map(({ id, label, insert }) => ({ id, label, insert }))
    if (kept.length === 0) storage()?.removeItem(pickedKey(key))
    else storage()?.setItem(pickedKey(key), JSON.stringify(kept))
  } catch {
    // A full storage only loses the mentions
  }
}

/** An empty or blank text forgets the draft. */
export function saveDraft(key: string, text: string): void {
  const store = storage()
  if (!store) return
  const before = store.getItem(itemKey(key)) ?? ''
  try {
    if (text.trim() === '') {
      store.removeItem(itemKey(key))
      store.removeItem(pickedKey(key))
    } else store.setItem(itemKey(key), text)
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

/** Forgets every draft of an account: at its sign-out. */
export function clearDrafts(
  store: Pick<Storage, 'removeItem'>,
  userId: string
): void {
  Object.keys(store)
    .filter(key => key.startsWith(`${PREFIX}${userId}|`))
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

/**
 * A reload drops the messages « Not sent » (they live in the memory of the
 * client, #685): their text goes back to the draft of the room, unless the
 * user already wrote another.
 */
export function keepUnsentAsDraft(
  roomId: string,
  messages: readonly { text: string; attachment: unknown; sendStatus: string }[]
): void {
  const key = draftKey(roomId)
  if (readDraft(key).trim() !== '') return
  const text = messages
    .filter(m => m.sendStatus === 'failed' && !m.attachment && m.text.trim())
    .map(m => m.text)
    .join('\n')
  if (text) saveDraft(key, text)
}
