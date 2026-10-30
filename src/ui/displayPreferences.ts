import { useEffect, useState, useSyncExternalStore } from 'react'

import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { STATUS_PRESETS, type StatusPreset } from '@/domain/text'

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
/** What lies behind a conversation: the Figma gradient or a plain paper. */
export type Wallpaper = 'default' | 'none'
export const WALLPAPERS: readonly Wallpaper[] = ['default', 'none']
/**
 * Who has read, under the newest message each one read (D470): nothing (the
 * ticks and the « … » menu alone, the default), their avatars or their names.
 */
export type SeenStyle = 'ticks' | 'avatars' | 'names'
export const SEEN_STYLES: readonly SeenStyle[] = ['ticks', 'avatars', 'names']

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
  /** The preset of the status picker; `dnd` goes with `doNotDisturb` (D439). */
  statusPreset: StatusPreset
  wallpaper: Wallpaper
  seenStyle: SeenStyle
  /** A press on who has read under a message lists them all (D501). */
  seenListOnClick: boolean
  /** The whole app in shades of grey, for colour blindness. */
  grayscale: boolean
  /** `null`: as the system (`prefers-contrast: more`, forced colours). */
  highContrast: boolean | null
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
  statusPreset: 'available',
  wallpaper: 'default',
  seenStyle: 'ticks',
  seenListOnClick: false,
  grayscale: false,
  highContrast: null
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
    statusPreset:
      STATUS_PRESETS.find(preset => preset === value.statusPreset) ??
      'available',
    wallpaper:
      WALLPAPERS.find(choice => choice === value.wallpaper) ?? 'default',
    seenStyle:
      SEEN_STYLES.find(choice => choice === value.seenStyle) ?? 'ticks',
    seenListOnClick: value.seenListOnClick === true,
    grayscale: value.grayscale === true,
    highContrast:
      value.highContrast === true
        ? true
        : value.highContrast === false
          ? false
          : null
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

/** « Do not disturb » and the status preset are one choice (D439). */
export function saveStatusPreset(preset: StatusPreset): void {
  saveDisplayPreferences({
    statusPreset: preset,
    doNotDisturb: preset === 'dnd'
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

const SYSTEM_QUERIES = ['(prefers-contrast: more)', '(forced-colors: active)']
const systemWantsContrast = (): boolean =>
  SYSTEM_QUERIES.some(query => window.matchMedia(query).matches)

/** The stored choice of high contrast, else what the system asks for. */
export function useHighContrast(): boolean {
  const { highContrast } = useDisplayPreferences()
  const [system, setSystem] = useState(systemWantsContrast)
  useEffect(() => {
    const lists = SYSTEM_QUERIES.map(query => window.matchMedia(query))
    const update = (): void => {
      setSystem(systemWantsContrast())
    }
    lists.forEach(list => {
      list.addEventListener('change', update)
    })
    return () => {
      lists.forEach(list => {
        list.removeEventListener('change', update)
      })
    }
  }, [])
  return highContrast ?? system
}
