export const DAY_MS = 86_400_000

const formatters = new Map<string, Intl.DateTimeFormat>()

export function knownZone(timeZone: string): string {
  try {
    formatterOf(timeZone)
    return timeZone
  } catch {
    return 'UTC'
  }
}

function formatterOf(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric'
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

export function localMsOf(instant: number, timeZone: string): number {
  const part: Record<string, number> = {}
  const at = (type: string): number => part[type] ?? 0
  for (const { type, value } of formatterOf(timeZone).formatToParts(instant)) {
    part[type] = Number(value)
  }
  return Date.UTC(
    at('year'),
    at('month') - 1,
    at('day'),
    at('hour'),
    at('minute'),
    at('second')
  )
}

const offsetAt = (instant: number, timeZone: string): number =>
  localMsOf(instant, timeZone) - Math.floor(instant / 1000) * 1000

export function instantOf(localMs: number, timeZone: string): number {
  const before = offsetAt(localMs - DAY_MS, timeZone)
  const after = offsetAt(localMs + DAY_MS, timeZone)
  const valid = [before, after]
    .map(offset => localMs - offset)
    .filter(instant => offsetAt(instant, timeZone) === localMs - instant)
  return valid.length > 0 ? Math.min(...valid) : localMs - before
}
