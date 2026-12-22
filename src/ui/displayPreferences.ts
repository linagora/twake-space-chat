import { useEffect, useState, useSyncExternalStore } from 'react'

import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@/app/languages'
import { STORAGE_KEYS } from '@/domain/extensions'
import { STATUS_PRESETS, type StatusPreset } from '@/domain/text'

export type ClockFormat = 'auto' | '12h' | '24h'
type Density = 'comfortable' | 'compact'
type RoomOrder = 'recent' | 'sections'
export type TextSize = 'small' | 'normal' | 'large'
export type BubbleAlign = 'own-right' | 'left'
export type Wallpaper = 'default' | 'none'
export const WALLPAPERS: readonly Wallpaper[] = ['default', 'none']
export type SeenStyle = 'ticks' | 'avatars' | 'names'
export const SEEN_STYLES: readonly SeenStyle[] = ['ticks', 'avatars', 'names']

export interface DisplayPreferences {
  clock: ClockFormat
  density: Density
  roomOrder: RoomOrder
  textSize: TextSize
  bubbleAlign: BubbleAlign
  language: 'auto' | SupportedLanguage
  statusPreset: StatusPreset
  wallpaper: Wallpaper
  seenStyle: SeenStyle
  grayscale: boolean
  highContrast: boolean | null
  markdownPreview: boolean
  popOutCalls: boolean
}

const KEY = STORAGE_KEYS.display
const DEFAULTS: DisplayPreferences = {
  clock: 'auto',
  density: 'comfortable',
  roomOrder: 'recent',
  textSize: 'normal',
  bubbleAlign: 'own-right',
  language: 'auto',
  statusPreset: 'available',
  wallpaper: 'default',
  seenStyle: 'ticks',
  grayscale: false,
  highContrast: null,
  markdownPreview: false,
  popOutCalls: false
}

const listeners = new Set<() => void>()
let cached: DisplayPreferences | null = null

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
    roomOrder: value.roomOrder === 'sections' ? 'sections' : 'recent',
    textSize:
      value.textSize === 'small' || value.textSize === 'large'
        ? value.textSize
        : 'normal',
    bubbleAlign: value.bubbleAlign === 'left' ? 'left' : 'own-right',
    language:
      SUPPORTED_LANGUAGES.find(lang => lang === value.language) ?? 'auto',
    statusPreset:
      STATUS_PRESETS.find(preset => preset === value.statusPreset) ??
      'available',
    wallpaper:
      WALLPAPERS.find(choice => choice === value.wallpaper) ?? 'default',
    seenStyle:
      SEEN_STYLES.find(choice => choice === value.seenStyle) ?? 'ticks',
    grayscale: value.grayscale === true,
    highContrast:
      value.highContrast === true
        ? true
        : value.highContrast === false
          ? false
          : null,
    markdownPreview: value.markdownPreview === true,
    popOutCalls: value.popOutCalls === true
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

export function saveStatusPreset(preset: StatusPreset): void {
  if (preset !== 'dnd') saveDisplayPreferences({ statusPreset: preset })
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
