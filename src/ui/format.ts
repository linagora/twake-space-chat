/** « 14:32 » in the language of the interface. */
export function formatTime(epochMs: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit'
  }).format(epochMs)
}

const DAY_MS = 86_400_000

const startOfDay = (epochMs: number): number => {
  const date = new Date(epochMs)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

/** The two moments fall on the same day, in the time zone of the user. */
export function isSameDay(a: number, b: number): boolean {
  return startOfDay(a) === startOfDay(b)
}

/**
 * « Today », « Yesterday », then « Monday 5 October » (the year when it is
 * not this one), in the language of the interface.
 */
export function formatDay(
  epochMs: number,
  now: number,
  locale: string
): string {
  const days = Math.round((startOfDay(epochMs) - startOfDay(now)) / DAY_MS)
  if (days === 0 || days === -1) {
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
