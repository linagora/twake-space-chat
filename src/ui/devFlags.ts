import { useCallback, useRef, useSyncExternalStore } from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'

const FLAG_KEYS = { meetIframe: STORAGE_KEYS.devMeetIframe } as const
const REVEALED_KEY = STORAGE_KEYS.devRevealed

const CLICKS_TO_REVEAL = 10
const MAX_PAUSE_MS = 3000

export type DevFlag = keyof typeof FLAG_KEYS

const listeners = new Set<() => void>()

const memory = new Map<string, boolean>()

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function read(key: string): boolean {
  return memory.get(key) ?? stored(key) === 'true'
}

function write(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, String(on))
    memory.delete(key)
  } catch {
    memory.set(key, on)
  }
  listeners.forEach(listener => {
    listener()
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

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
