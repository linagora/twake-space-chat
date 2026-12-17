import { useSyncExternalStore } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import {
  DEFAULT_SHORTCUTS,
  parseShortcuts,
  type Shortcut,
  type ShortcutAction,
  type ShortcutBindings
} from '@/domain/shortcuts'

const KEY = STORAGE_KEYS.shortcuts
const listeners = new Set<() => void>()
let cached: ShortcutBindings | null = null

function readShortcuts(): ShortcutBindings {
  if (cached) return cached
  let stored: unknown = null
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Blocked or broken storage: the defaults
  }
  cached = parseShortcuts(stored)
  return cached
}

export function saveShortcut(action: ShortcutAction, shortcut: Shortcut): void {
  cached = { ...readShortcuts(), [action]: shortcut }
  try {
    localStorage.setItem(KEY, JSON.stringify(cached))
  } catch {
    // Kept for this page only
  }
  listeners.forEach(listener => {
    listener()
  })
}

export function resetShortcut(action: ShortcutAction): void {
  saveShortcut(action, DEFAULT_SHORTCUTS[action])
}

function onStorage(event: StorageEvent): void {
  if (event.key !== KEY && event.key !== null) return
  cached = null
  listeners.forEach(listener => {
    listener()
  })
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

export function useShortcuts(): ShortcutBindings {
  return useSyncExternalStore(subscribe, readShortcuts, () => DEFAULT_SHORTCUTS)
}
