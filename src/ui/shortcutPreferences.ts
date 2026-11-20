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

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The key of every action on this device. Subscribes to the store with
 * useSyncExternalStore, so that a key saved in the Settings works at once
 * wherever it is read; the object stays the same until a save.
 *
 * Used by: ShortcutsSettings, ShortcutsDialog, QuickSwitcher, useShortcutKeys.
 */
export function useShortcuts(): ShortcutBindings {
  return useSyncExternalStore(subscribe, readShortcuts, () => DEFAULT_SHORTCUTS)
}
