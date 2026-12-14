import { useSyncExternalStore } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import { type ComposerSuggestion } from '@/ds/Composer/types'

const PREFIX = STORAGE_KEYS.draft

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
  startSync()
}

/**
 * The other open tabs keep the same drafts (#930, D512): each change goes to
 * them through a BroadcastChannel, in memory, never through `localStorage`
 * (D16). A new tab asks them for theirs. The last change wins.
 */
let channel: BroadcastChannel | null = null
const remoteListeners = new Set<(key: string) => void>()

function startSync(): void {
  if (channel || typeof BroadcastChannel === 'undefined') return
  const opened = new BroadcastChannel(STORAGE_KEYS.draftsChannel)
  channel = opened
  // Only the tab that asked takes the answers: a stale tab (restored after
  // Chrome discarded it) must never overwrite the composer of an open one
  const asker = Math.random().toString(36).slice(2)
  // What this tab held when it asked: an item no open tab has any more was
  // sent or cleared meanwhile, unless this tab changed it since
  let held: Record<string, string | null> | null = draftItems(storage())
  opened.onmessage = ({ data }: MessageEvent<unknown>) => {
    const store = storage()
    if (!store || typeof data !== 'object' || data === null) return
    if ('ask' in data) {
      opened.postMessage({ to: data.ask, drafts: draftItems(store) })
      return
    }
    if ('to' in data) {
      const { to, drafts } = data as { to?: unknown; drafts?: unknown }
      if (to !== asker || typeof drafts !== 'object' || drafts === null) return
      Object.entries(held ?? {}).forEach(([item, value]) => {
        if (!(item in drafts) && store.getItem(item) === value)
          applyRemote(store, item, null)
      })
      held = null
      Object.entries(drafts).forEach(([item, value]) => {
        take(store, item, value)
      })
      return
    }
    const { item, value } = data as { item?: unknown; value?: unknown }
    take(store, item, value)
  }
  opened.postMessage({ ask: asker })
}

function draftItems(store: Storage | null): Record<string, string | null> {
  return Object.fromEntries(
    Object.keys(store ?? {})
      .filter(item => item.startsWith(PREFIX))
      .map(item => [item, store?.getItem(item) ?? null])
  )
}

function take(store: Storage, item: unknown, value: unknown): void {
  // Only a draft item: the same origin keeps the session in this storage
  if (typeof item !== 'string' || !item.startsWith(PREFIX)) return
  if (value !== null && typeof value !== 'string') return
  applyRemote(store, item, value)
}

/** Closes the channel to the other tabs (the tests). */
export function stopDraftSync(): void {
  channel?.close()
  channel = null
}

/** Writes an item of this tab and passes it on to the other tabs. */
function write(store: Storage, item: string, value: string | null): void {
  if (value === null) store.removeItem(item)
  else store.setItem(item, value)
  channel?.postMessage({ item, value })
}

function applyRemote(store: Storage, item: string, value: string | null): void {
  // Several tabs answer a new one: what this tab has already changes nothing
  if (store.getItem(item) === value) return
  const isText = !item.endsWith('#picked')
  const textItem = isText ? item : item.slice(0, -7)
  try {
    if (value !== null) store.setItem(item, value)
    else {
      store.removeItem(item)
      // A cleared text takes its mentions with it, in one message
      if (isText) store.removeItem(`${item}#picked`)
    }
  } catch {
    return
  }
  const own = `${PREFIX}${account}|`
  if (!textItem.startsWith(own)) return
  // Another tab writing on in a room shown here: its row shows the new text
  // (#1359 review; the text differs, the check above). Local typing tells
  // only an appearance or a removal: the composer never renders the list at
  // each key
  if (isText) notify()
  const key = textItem.slice(own.length)
  remoteListeners.forEach(listener => {
    listener(key)
  })
}

/** Calls `listener` with its key when another tab changed a draft of the account. */
export function onRemoteDraft(listener: (key: string) => void): () => void {
  remoteListeners.add(listener)
  return () => {
    remoteListeners.delete(listener)
  }
}

/** The room list shows « Draft »: tell it when one appears or goes. */
function toggled(before: string, after: string): void {
  if ((before.trim() === '') === (after.trim() === '')) return
  notify()
}

function notify(): void {
  version += 1
  listeners.forEach(listener => {
    listener()
  })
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
  const store = storage()
  if (!store) return
  try {
    const kept = picked.map(({ id, label, insert }) => ({ id, label, insert }))
    write(store, pickedKey(key), kept.length ? JSON.stringify(kept) : null)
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
      // The other tabs drop the mentions with the text (applyRemote)
      store.removeItem(pickedKey(key))
      write(store, itemKey(key), null)
    } else write(store, itemKey(key), text)
  } catch {
    // A full storage only loses the draft
  }
  toggled(before, text)
}

/**
 * Adds a text under the draft of a conversation, and shows it in the composer
 * on screen, as a change made in another tab.
 * Used by: AssistantPanel (« Insert » under an answer).
 */
export function appendToDraft(key: string, text: string): void {
  saveDraft(key, [readDraft(key).trimEnd(), text].filter(Boolean).join('\n'))
  remoteListeners.forEach(listener => {
    listener(key)
  })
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

/**
 * Re-renders when a conversation gains or loses its draft, or another tab
 * changes the text of one.
 */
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
