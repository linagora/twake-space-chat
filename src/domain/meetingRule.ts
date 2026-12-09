import { MAX_RULE_LENGTH } from './meetingRecurrenceContent'

export interface ByDay {
  /** 0 for every one; 2 the second, -1 the last. */
  ordinal: number
  /** Monday is 0. */
  weekday: number
}

export interface Rule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'
  interval: number
  count: number | null
  /** As written: `YYYYMMDD`, `YYYYMMDDTHHMMSS`, with a `Z` or not. */
  until: string | null
  weekStart: number
  byMonth: number[]
  byMonthDay: number[]
  byDay: ByDay[]
  bySetPos: number[]
}

const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']
const FREQS = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']
const MAX_LIST = 400

function intIn(text: string, min: number, max: number): number | null {
  const value = /^[+-]?\d{1,6}$/.test(text) ? Number(text) : NaN
  return value >= min && value <= max ? value : null
}

function listOf<T>(text: string, one: (item: string) => T | null): T[] | null {
  const items = text.split(',')
  if (items.length > MAX_LIST) return null
  const read = items.map(one)
  return read.every(item => item !== null) ? read : null
}

const nonZero = (min: number, max: number) => (item: string) => {
  const value = intIn(item, min, max)
  return value === 0 ? null : value
}

function dayOf(item: string): ByDay | null {
  const match = /^([+-]?\d{1,2})?([A-Z]{2})$/.exec(item)
  const weekday = WEEKDAYS.indexOf(match?.[2] ?? '')
  const given = match?.[1]
  const ordinal = given === undefined ? 0 : nonZero(-53, 53)(given)
  return weekday < 0 || ordinal === null ? null : { ordinal, weekday }
}

type Part = Partial<Rule> | null

const SETTERS: Record<string, (value: string) => Part> = {
  FREQ: v => (FREQS.includes(v) ? { freq: v as Rule['freq'] } : null),
  INTERVAL: v => with_('interval', intIn(v, 1, 99_999)),
  COUNT: v => with_('count', intIn(v, 1, 999_999)),
  UNTIL: v => with_('until', /^\d{8}(T\d{6}Z?)?$/.test(v) ? v : null),
  WKST: v =>
    with_('weekStart', WEEKDAYS.includes(v) ? WEEKDAYS.indexOf(v) : null),
  BYMONTH: v => with_('byMonth', listOf(v, nonZero(1, 12))),
  BYMONTHDAY: v => with_('byMonthDay', listOf(v, nonZero(-31, 31))),
  BYSETPOS: v => with_('bySetPos', listOf(v, nonZero(-366, 366))),
  BYDAY: v => with_('byDay', listOf(v, dayOf))
}

function with_<K extends keyof Rule>(key: K, value: Rule[K] | null): Part {
  return value === null ? null : { [key]: value }
}

/**
 * The rule as a value, null for text that is not one, a part this does not
 * know or support (an hour, a week number, a day of the year, a frequency
 * under a day) or parts that contradict each other: such a meeting is read as
 * its first occurrence alone, never at a wrong date.
 */
export function parseRule(text: string): Rule | null {
  if (text.length > MAX_RULE_LENGTH) return null
  const rule = {
    freq: 'DAILY',
    interval: 1,
    count: null,
    until: null,
    weekStart: 0,
    byMonth: [],
    byMonthDay: [],
    byDay: [],
    bySetPos: []
  } as Rule
  const seen = new Set<string>()
  for (const part of text.split(';')) {
    const found = readPart(part, seen)
    if (!found) return null
    Object.assign(rule, found)
  }
  return isCoherent(rule, seen) ? rule : null
}

/** One `KEY=value` part, null if unknown, repeated or malformed. */
function readPart(part: string, seen: Set<string>): Part {
  const [key = '', value, ...rest] = part.split('=')
  if (!Object.hasOwn(SETTERS, key) || value === undefined) return null
  if (rest.length > 0 || seen.has(key)) return null
  seen.add(key)
  return SETTERS[key]?.(value) ?? null
}

function isCoherent(rule: Rule, seen: Set<string>): boolean {
  const ordinals = rule.byDay.some(day => day.ordinal !== 0)
  const longer = rule.freq === 'MONTHLY' || rule.freq === 'YEARLY'
  return (
    seen.has('FREQ') &&
    !(rule.count !== null && rule.until !== null) &&
    (longer || !ordinals) &&
    (rule.freq !== 'WEEKLY' || rule.byMonthDay.length === 0)
  )
}
