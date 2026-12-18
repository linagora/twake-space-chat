import { useSyncExternalStore } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import { type ComposerSuggestion } from '@/ds/Composer/types'

const PREFIX = STORAGE_KEYS.draft

const listeners = new Set<() => void>()
let version = 0
let account = ''

export function setDraftAccount(userId: string): void {
  account = userId
  startSync()
}

let channel: BroadcastChannel | null = null
const remoteListeners = new Set<(key: string) => void>()

function startSync(): void {
  if (channel || typeof BroadcastChannel === 'undefined') return
  const opened = new BroadcastChannel(STORAGE_KEYS.draftsChannel)
  channel = opened
  const asker = Math.random().toString(36).slice(2)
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
  if (typeof item !== 'string' || !item.startsWith(PREFIX)) return
  if (value !== null && typeof value !== 'string') return
  applyRemote(store, item, value)
}

export function stopDraftSync(): void {
  channel?.close()
  channel = null
}

function write(store: Storage, item: string, value: string | null): void {
  if (value === null) store.removeItem(item)
  else store.setItem(item, value)
  channel?.postMessage({ item, value })
}

function applyRemote(store: Storage, item: string, value: string | null): void {
  if (store.getItem(item) === value) return
  const isText = !item.endsWith('#picked')
  const textItem = isText ? item : item.slice(0, -7)
  try {
    if (value !== null) store.setItem(item, value)
    else {
      store.removeItem(item)
      if (isText) store.removeItem(`${item}#picked`)
    }
  } catch {
    return
  }
  const own = `${PREFIX}${account}|`
  if (!textItem.startsWith(own)) return
  if (isText) notify()
  const key = textItem.slice(own.length)
  remoteListeners.forEach(listener => {
    listener(key)
  })
}

export function onRemoteDraft(listener: (key: string) => void): () => void {
  remoteListeners.add(listener)
  return () => {
    remoteListeners.delete(listener)
  }
}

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

export function saveDraft(key: string, text: string): void {
  const store = storage()
  if (!store) return
  const before = store.getItem(itemKey(key)) ?? ''
  try {
    if (text.trim() === '') {
      store.removeItem(pickedKey(key))
      write(store, itemKey(key), null)
    } else write(store, itemKey(key), text)
  } catch {
    // A full storage only loses the draft
  }
  toggled(before, text)
}

export function appendToDraft(key: string, text: string): void {
  saveDraft(key, [readDraft(key).trimEnd(), text].filter(Boolean).join('\n'))
  remoteListeners.forEach(listener => {
    listener(key)
  })
}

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
