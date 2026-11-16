import { useCallback, useRef, useSyncExternalStore } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'

const FLAG_KEYS = { meetIframe: STORAGE_KEYS.devMeetIframe } as const
const REVEALED_KEY = STORAGE_KEYS.devRevealed

/** Clicks on the version line that reveal the Development section, and the longest pause between two. */
const CLICKS_TO_REVEAL = 10
const MAX_PAUSE_MS = 3000

export type DevFlag = keyof typeof FLAG_KEYS

const listeners = new Set<() => void>()

/** Session fallback for when storage is blocked (private window). */
const memory = new Map<string, boolean>()

/** The stored value, or null when the storage holds none or cannot be read. */
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** Reads one device-local switch: the session fallback first (it holds the latest write the storage refused), then the storage. */
function read(key: string): boolean {
  return memory.get(key) ?? stored(key) === 'true'
}

/** Keeps the switch for the next load, then tells every component reading it. */
function write(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, String(on))
    memory.delete(key)
  } catch {
    // Storage blocked (private window): the switch lasts for the session only
    memory.set(key, on)
  }
  listeners.forEach(listener => {
    listener()
  })
}

/** Also follows a change made in another tab of the browser. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/**
 * A development switch of this device (hidden Development section of the
 * Settings). It lives in localStorage; a store read with
 * useSyncExternalStore makes every component that reads it follow a change
 * without a reload.
 *
 * Used by: DevelopmentSettings
 *
 * @returns `[isOn, setOn]`
 */
export function useDevFlag(
  name: DevFlag
): readonly [boolean, (on: boolean) => void] {
  const key = FLAG_KEYS[name]
  const on = useSyncExternalStore(subscribe, () => read(key))
  const setOn = useCallback(
    (next: boolean) => {
      write(key, next)
    },
    [key]
  )
  return [on, setOn] as const
}

/**
 * Whether the Development section is shown, and the counter that reveals it:
 * `onVersionClick` is called for each click on the version line of « About »;
 * 10 clicks less than 3 s apart reveal it. `onSelect(id)` is called for each
 * section chosen in the list and starts the count again.
 *
 * Used by: SettingsScreen
 */
export function useDevReveal(): {
  revealed: boolean
  onVersionClick: () => void
  onSelect: (sectionId: string) => void
} {
  const revealed = useSyncExternalStore(subscribe, () => read(REVEALED_KEY))
  const count = useRef({ clicks: 0, at: 0 })
  const onVersionClick = useCallback(() => {
    const now = Date.now()
    const last = count.current
    const clicks = now - last.at <= MAX_PAUSE_MS ? last.clicks + 1 : 1
    count.current = { clicks, at: now }
    if (clicks >= CLICKS_TO_REVEAL) write(REVEALED_KEY, true)
  }, [])
  const onSelect = useCallback(() => {
    count.current = { clicks: 0, at: 0 }
  }, [])
  return { revealed, onVersionClick, onSelect }
}
