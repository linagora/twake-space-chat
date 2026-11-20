import { useSyncExternalStore } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import {
  DEFAULT_SHORTCUTS,
  parseShortcuts,
  type Shortcut,
  type ShortcutAction,
  type ShortcutBindings
} from '@/domain/shortcuts'

// The keys of Settings › Shortcuts, per device (Clément, 2026-11-20), kept
// in the storage of the browser as the display choices are
// (displayPreferences.ts): one object for the page, read once, replaced on
// every save so that the screens reading it render again.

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

/**
 * Gives `action` a new key, at once on every screen and for the next visits.
 * The key is checked before (`checkShortcut`). Used by: ShortcutsSettings.
 */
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

/** Gives `action` its default key back. Used by: ShortcutsSettings. */
export function resetShortcut(action: ShortcutAction): void {
  saveShortcut(action, DEFAULT_SHORTCUTS[action])
}

/**
 * A key saved in another tab of the browser: read it again. `key` is null
 * when that tab cleared the whole storage.
 */
function onStorage(event: StorageEvent): void {
  if (event.key !== KEY && event.key !== null) return
  cached = null
  listeners.forEach(listener => {
    listener()
  })
}

/** The page listens to the other tabs while a screen reads the keys. */
function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) window.addEventListener('storage', onStorage)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener('storage', onStorage)
  }
}

/**
 * The key of every action on this device. Subscribes to the store with
 * useSyncExternalStore, so that a key saved in the Settings works at once
 * wherever it is read, in this tab and the others; the object stays the same
 * until a save.
 *
 * Used by: ShortcutsSettings, ShortcutsDialog, QuickSwitcher, useShortcutKeys.
 */
export function useShortcuts(): ShortcutBindings {
  return useSyncExternalStore(subscribe, readShortcuts, () => DEFAULT_SHORTCUTS)
}
