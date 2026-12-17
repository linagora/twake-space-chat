import { type Translate } from './useI18n'

const dateFormats = new Map<string, Intl.DateTimeFormat>()

let zone = { offset: Number.NaN, name: '' }

function systemZone(): string {
  const offset = new Date().getTimezoneOffset()
  if (offset !== zone.offset) {
    zone = { offset, name: Intl.DateTimeFormat().resolvedOptions().timeZone }
  }
  return zone.name
}

function dateFormat(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${systemZone()}|${JSON.stringify(options)}`
  const kept = dateFormats.get(key)
  if (kept) return kept
  const made = new Intl.DateTimeFormat(locale, options)
  dateFormats.set(key, made)
  return made
}

export function formatTime(
  epochMs: number,
  locale: string,
  clock: 'auto' | '12h' | '24h' = 'auto'
): string {
  return dateFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(clock === 'auto' ? {} : { hourCycle: clock === '24h' ? 'h23' : 'h12' })
  }).format(epochMs)
}

const SIZE_UNITS = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const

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

export function formatShortDate(epochMs: number): string {
  return dateFormat('en-GB', {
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
  return dateFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(new Date(epochMs).getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: 'numeric' })
  }).format(epochMs)
}

export function formatListTime(
  epochMs: number,
  now: number,
  locale: string,
  clock: 'auto' | '12h' | '24h' = 'auto'
): string {
  const days = Math.round((startOfDay(now) - startOfDay(epochMs)) / DAY_MS)
  if (days === 0) return formatTime(epochMs, locale, clock)
  if (days > 0 && days < 7) {
    return dateFormat(locale, { weekday: 'short' }).format(epochMs)
  }
  return dateFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(new Date(epochMs).getFullYear() === new Date(now).getFullYear()
      ? {}
      : { year: '2-digit' })
  }).format(epochMs)
}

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

export function formatDueDate(date: string, locale: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number)
  return dateFormat(locale, { day: 'numeric', month: 'short' }).format(
    new Date(year, month - 1, day)
  )
}
