import { type Translate } from './useI18n'

/**
 * « 14:32 » in the language of the interface; `clock` forces a 12- or a
 * 24-hour clock whatever the language.
 */
export function formatTime(
  epochMs: number,
  locale: string,
  clock: 'auto' | '12h' | '24h' = 'auto'
): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(clock === 'auto' ? {} : { hourCycle: clock === '24h' ? 'h23' : 'h12' })
  }).format(epochMs)
}

const SIZE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const

/** « 3 kB » in the language of the interface (units of 1000). */
export function formatFileSize(bytes: number, locale: string): string {
  const power = Math.min(
    Math.floor(Math.log10(Math.max(bytes, 1)) / 3),
    SIZE_UNITS.length - 1
  )
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: SIZE_UNITS[power],
    unitDisplay: power === 0 ? 'long' : 'short',
    maximumFractionDigits: power === 0 ? 0 : 1
  }).format(bytes / 1000 ** power)
}

/** « 16 min 48 sec »: short units of the language, zero parts left out. */
export function formatCallDuration(ms: number, locale: string): string {
  const total = Math.floor(ms / 1000)
  const parts = [
    ['hour', Math.floor(total / 3600)],
    ['minute', Math.floor(total / 60) % 60],
    ['second', total % 60]
  ] as const
  const shown = parts.filter(([, value]) => value > 0)
  return (shown.length > 0 ? shown : [parts[2]])
    .map(([unit, value]) =>
      new Intl.NumberFormat(locale, {
        style: 'unit',
        unit,
        unitDisplay: 'short'
      }).format(value)
    )
    .join(' ')
}

/** « 08/10/26 »: day, month, year, whatever the language (as asked). */
export function formatShortDate(epochMs: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit'
  }).format(epochMs)
}

const DAY_MS = 86_400_000

const startOfDay = (epochMs: number): number => {
  const date = new Date(epochMs)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/**
 * « Today », « Yesterday », « Tomorrow » (a scheduled message), then
 * « Monday 5 October » (the year when it is not this one), in the language
 * of the interface.
 */
export function formatDay(
  epochMs: number,
  now: number,
  locale: string
): string {
  const days = Math.round((startOfDay(epochMs) - startOfDay(now)) / DAY_MS)
  if (Math.abs(days) <= 1) {
    const word = new Intl.RelativeTimeFormat(locale, {
      numeric: 'auto'
    }).format(days, 'day')
    return word.charAt(0).toLocaleUpperCase(locale) + word.slice(1)
  }
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(new Date(epochMs).getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: 'numeric' })
  }).format(epochMs)
}

/**
 * When a conversation last moved, short enough for a list: the time today,
 * the day this week (« Mon »), « 28 Jul » before, with the year when it is
 * not this one.
 */
export function formatListTime(
  epochMs: number,
  now: number,
  locale: string,
  clock: 'auto' | '12h' | '24h' = 'auto'
): string {
  const days = Math.round((startOfDay(now) - startOfDay(epochMs)) / DAY_MS)
  if (days === 0) return formatTime(epochMs, locale, clock)
  if (days > 0 && days < 7) {
    return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(epochMs)
  }
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(new Date(epochMs).getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: '2-digit' })
  }).format(epochMs)
}

/** « 2 minutes ago », in the language of the interface. */
export function formatAge(
  epochMs: number,
  now: number,
  locale: string
): string {
  const seconds = Math.round((epochMs - now) / 1000)
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60]
  ]
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      return formatter.format(Math.round(seconds / size), unit)
    }
  }
  return formatter.format(seconds, 'second')
}

/**
 * « is typing… » alone in a direct chat (the name is in the header), else
 * « Pierre Martin is typing… », two names, then « Several people… ».
 */
export function describeTyping(
  names: readonly string[],
  t: Translate,
  isDirect = false
): string | null {
  const [first, second] = names
  if (first === undefined) return null
  if (isDirect) return t('chat.typingDirect')
  if (second === undefined) return t('chat.typingOne', { name: first })
  if (names.length === 2) return t('chat.typingTwo', { first, second })
  return t('chat.typingMany')
}
