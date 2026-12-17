import { type SettingsSnapshotEvent } from '@/application/analytics/events'
import { widthBucketOf } from '@/domain/screenWidth'
import { type ScribePrompt } from '@/domain/scribe'

import { type DisplayPreferences } from './displayPreferences'

const DAY_MS = 86_400_000

export function isoWeekOf(date: Date): string {
  const day = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  )
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7))
  const year = day.getUTCFullYear()
  const week = Math.ceil(
    ((day.getTime() - Date.UTC(year, 0, 1)) / DAY_MS + 1) / 7
  )
  return `${String(year)}-W${String(week).padStart(2, '0')}`
}

type Browser = SettingsSnapshotEvent['browser']
type System = SettingsSnapshotEvent['os']

const BROWSERS: readonly (readonly [RegExp, Browser])[] = [
  [/OPR\/|SamsungBrowser\//, 'other'],
  [/Edg(A|iOS)?\//, 'edge'],
  [/Firefox\/|FxiOS\//, 'firefox'],
  [/Chrome\/|CriOS\//, 'chrome'],
  [/Safari\//, 'safari']
]

const SYSTEMS: readonly (readonly [RegExp, System])[] = [
  [/iPhone|iPad|iPod/, 'ios'],
  [/Android/, 'android'],
  [/Windows/, 'windows'],
  [/Macintosh|Mac OS X/, 'mac'],
  [/Linux/, 'linux']
]

const firstMatch = <T>(
  table: readonly (readonly [RegExp, T])[],
  userAgent: string,
  none: T
): T => table.find(([pattern]) => pattern.test(userAgent))?.[1] ?? none

export function browserOf(userAgent: string): Browser {
  return firstMatch(BROWSERS, userAgent, 'other')
}

export function osOf(userAgent: string): System {
  return firstMatch(SYSTEMS, userAgent, 'other')
}

export interface SettingsSnapshotInput {
  display: DisplayPreferences
  themeMode: SettingsSnapshotEvent['themeMode']
  isAutoplay: boolean
  composerStyle: SettingsSnapshotEvent['composerStyle']
  composerArm: SettingsSnapshotEvent['composerArm']
  autoTranslate: ScribePrompt | null
  userAgent: string
  isInstalled: boolean
  isEmbedded: boolean
  accountCount: number
  viewportWidth: number
  screenWidth: number
}

const CONTRAST = { true: 'on', false: 'off', null: 'system' } as const
const contrastOf = (
  chosen: boolean | null
): SettingsSnapshotEvent['highContrast'] =>
  CONTRAST[String(chosen) as keyof typeof CONTRAST]

const clampAccounts = (count: number): number => Math.min(Math.max(count, 1), 5)

export function buildSettingsSnapshot(
  input: SettingsSnapshotInput
): SettingsSnapshotEvent {
  const { display } = input
  return {
    name: 'settings_snapshot',
    themeMode: input.themeMode,
    language: display.language,
    density: display.density,
    roomOrder: display.roomOrder,
    wallpaper: display.wallpaper,
    seenStyle: display.seenStyle,
    markdownPreview: display.markdownPreview,
    textSize: display.textSize,
    highContrast: contrastOf(display.highContrast),
    grayscale: display.grayscale,
    bubbleAlign: display.bubbleAlign,
    clock: display.clock,
    popOutCalls: display.popOutCalls,
    isAutoplay: input.isAutoplay,
    composerStyle: input.composerStyle,
    composerArm: input.composerArm,
    autoTranslate: input.autoTranslate ?? 'off',
    browser: browserOf(input.userAgent),
    os: osOf(input.userAgent),
    isInstalled: input.isInstalled,
    isEmbedded: input.isEmbedded,
    accountCount: clampAccounts(input.accountCount),
    viewport: widthBucketOf(input.viewportWidth),
    screen: widthBucketOf(input.screenWidth)
  }
}
