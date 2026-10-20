import { useSyncExternalStore } from 'react'

import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'

/** `auto`: as the language of the interface writes the time. */
export type ClockFormat = 'auto' | '12h' | '24h'
type Density = 'comfortable' | 'compact'
/**
 * The room list: every room by its last activity, as the Figma mockups, or
 * by kind under titles (`sections`, the former default).
 */
type RoomOrder = 'recent' | 'sections'
export type TextSize = 'small' | 'normal' | 'large'
/** `own-right`: own messages on the right; `left`: every message on the left. */
export type BubbleAlign = 'own-right' | 'left'
/** What lies behind a conversation: the Figma gradient, a plain paper, or another gradient. */
export type Wallpaper = 'default' | 'none' | 'ocean' | 'sunset' | 'forest'
export const WALLPAPERS: readonly Wallpaper[] = [
  'default',
  'none',
  'ocean',
  'sunset',
  'forest'
]

export interface DisplayPreferences {
  clock: ClockFormat
  density: Density
  roomOrder: RoomOrder
  textSize: TextSize
  bubbleAlign: BubbleAlign
  /** `auto`: the language of the browser. */
  language: 'auto' | SupportedLanguage
  /** Do not disturb: no dialog for an incoming call on this device. */
  doNotDisturb: boolean
  wallpaper: Wallpaper
  /** Smaller avatars in the room list, without the reduced view. */
  smallAvatars: boolean
  /** The whole app in shades of grey, for colour blindness. */
  grayscale: boolean
}

const KEY = 'twake-chat.display'
const DEFAULTS: DisplayPreferences = {
  clock: 'auto',
  density: 'comfortable',
  roomOrder: 'recent',
  textSize: 'normal',
  bubbleAlign: 'own-right',
  language: 'auto',
  doNotDisturb: false,
  wallpaper: 'default',
  smallAvatars: false,
  grayscale: false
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
    // The former `category`, stored with any setting, is the new default
    roomOrder: value.roomOrder === 'sections' ? 'sections' : 'recent',
    textSize:
      value.textSize === 'small' || value.textSize === 'large'
        ? value.textSize
        : 'normal',
    bubbleAlign: value.bubbleAlign === 'left' ? 'left' : 'own-right',
    language:
      SUPPORTED_LANGUAGES.find(lang => lang === value.language) ?? 'auto',
    doNotDisturb: value.doNotDisturb === true,
    wallpaper:
      WALLPAPERS.find(choice => choice === value.wallpaper) ?? 'default',
    smallAvatars: value.smallAvatars === true,
    grayscale: value.grayscale === true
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
