import { useSyncExternalStore } from 'react'

/** `auto`: as the language of the interface writes the time. */
export type ClockFormat = 'auto' | '12h' | '24h'
export type Density = 'comfortable' | 'compact'
/** The room list: by kind under titles, or every room by its last activity. */
export type RoomOrder = 'category' | 'recent'

export interface DisplayPreferences {
  clock: ClockFormat
  density: Density
  roomOrder: RoomOrder
}

const KEY = 'twake-chat.display'
const DEFAULTS: DisplayPreferences = {
  clock: 'auto',
  density: 'comfortable',
  roomOrder: 'category'
}

const listeners = new Set<() => void>()
let cached: DisplayPreferences | null = null

/** Choices of this device, in the storage of the browser (no content). */
export function readDisplayPreferences(): DisplayPreferences {
  if (cached) return cached
  let stored: unknown = null
  try {
    stored = JSON.parse(localStorage.getItem(KEY) ?? 'null')
  } catch {
    // Blocked or broken storage: the defaults
  }
  const value =
    typeof stored === 'object' && stored !== null
      ? (stored as Record<string, unknown>)
      : {}
  cached = {
    clock:
      value.clock === '12h' || value.clock === '24h' ? value.clock : 'auto',
    density: value.density === 'compact' ? 'compact' : 'comfortable',
    roomOrder: value.roomOrder === 'recent' ? 'recent' : 'category'
  }
  return cached
}

export function saveDisplayPreferences(
  change: Partial<DisplayPreferences>
): void {
  cached = { ...readDisplayPreferences(), ...change }
  try {
    localStorage.setItem(KEY, JSON.stringify(cached))
  } catch {
    // Kept for this page only
  }
  listeners.forEach(listener => {
    listener()
  })
}

export function useDisplayPreferences(): DisplayPreferences {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    readDisplayPreferences,
    () => DEFAULTS
  )
}
