import { type Rule } from './meetingRule'
import { DAY_MS } from './meetingZone'

/** Periods walked at most. */
const MAX_PERIODS = 20_000
/** How far after `now` a day is looked for: a rule that never matches ends there. */
const HORIZON_DAYS = 50 * 366

const dayNumber = (year: number, month: number, dom: number): number =>
  Math.floor(Date.UTC(year, month, dom) / DAY_MS)

/** Monday is 0; the day 0 is Thursday 1 January 1970. */
const weekdayOf = (day: number): number => (((day + 3) % 7) + 7) % 7

interface Calendar {
  year: number
  month: number
  dom: number
  weekday: number
  monthLength: number
  yearLength: number
  dayOfYear: number
}

function calendarOf(day: number): Calendar {
  const date = new Date(day * DAY_MS)
  const year = date.getUTCFullYear()
  const month = date.getUTCMonth()
  const yearStart = dayNumber(year, 0, 1)
  return {
    year,
    month,
    dom: date.getUTCDate(),
    weekday: weekdayOf(day),
    monthLength: dayNumber(year, month + 1, 1) - dayNumber(year, month, 1),
    yearLength: dayNumber(year + 1, 0, 1) - yearStart,
    dayOfYear: day - yearStart + 1
  }
}

/** What an unsaid part of the rule is: the day of the master. */
function withDefaults(rule: Rule, master: Calendar): Rule {
  const noDay = rule.byMonthDay.length === 0 && rule.byDay.length === 0
  if (rule.freq === 'WEEKLY' && rule.byDay.length === 0) {
    return { ...rule, byDay: [{ ordinal: 0, weekday: master.weekday }] }
  }
  if (rule.freq === 'MONTHLY' && noDay) {
    return { ...rule, byMonthDay: [master.dom] }
  }
  if (rule.freq === 'YEARLY' && noDay) {
    return {
      ...rule,
      byMonthDay: [master.dom],
      byMonth: rule.byMonth.length ? rule.byMonth : [master.month + 1]
    }
  }
  return rule
}

/** The nth such weekday of the month, or of the year, from either end. */
function ordinalMatches(rule: Rule, ordinal: number, c: Calendar): boolean {
  const inYear = rule.freq === 'YEARLY' && rule.byMonth.length === 0
  const index = inYear ? c.dayOfYear : c.dom
  const length = inYear ? c.yearLength : c.monthLength
  return ordinal > 0
    ? Math.ceil(index / 7) === ordinal
    : Math.ceil((length - index + 1) / 7) === -ordinal
}

function matches(rule: Rule, day: number): boolean {
  const c = calendarOf(day)
  const monthDay = (value: number): boolean =>
    value > 0 ? value === c.dom : c.monthLength + value + 1 === c.dom
  return (
    (rule.byMonth.length === 0 || rule.byMonth.includes(c.month + 1)) &&
    (rule.byMonthDay.length === 0 || rule.byMonthDay.some(monthDay)) &&
    (rule.byDay.length === 0 ||
      rule.byDay.some(
        ({ ordinal, weekday }) =>
          weekday === c.weekday &&
          (ordinal === 0 || ordinalMatches(rule, ordinal, c))
      ))
  )
}

/** The first and last day of the period `k` and the days of the master's. */
function periodOf(rule: Rule, master: number, k: number): [number, number] {
  const step = rule.interval * k
  const c = calendarOf(master)
  switch (rule.freq) {
    case 'DAILY':
      return [master + step, master + step]
    case 'WEEKLY': {
      const first = master - ((c.weekday - rule.weekStart + 7) % 7) + 7 * step
      return [first, first + 6]
    }
    case 'MONTHLY': {
      const months = c.year * 12 + c.month + step
      const [year, month] = [Math.floor(months / 12), months % 12]
      return [dayNumber(year, month, 1), dayNumber(year, month + 1, 1) - 1]
    }
    case 'YEARLY':
      return [
        dayNumber(c.year + step, 0, 1),
        dayNumber(c.year + step + 1, 0, 1) - 1
      ]
  }
}

/** The days of a period the rule keeps, BYSETPOS applied, from the master on. */
function periodDays(
  rule: Rule,
  from: number,
  to: number,
  master: number
): number[] {
  const days: number[] = []
  for (let day = from; day <= to; day += 1) {
    if (matches(rule, day)) days.push(day)
  }
  const chosen = rule.bySetPos.length
    ? [...new Set(rule.bySetPos.map(at => days.at(at > 0 ? at - 1 : at)))]
        .filter(day => day !== undefined)
        .toSorted((a, b) => a - b)
    : days
  return chosen.filter(day => day >= master)
}

/** The longest a period of the frequency lasts, in days, to start a walk late. */
const LONGEST = { DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 }

/**
 * The days the rule gives, in order, from the master's. Without COUNT the walk
 * starts near `nowDay` (what came before is over); the work is bounded in
 * periods and in how far after `now` it looks.
 */
export function* candidateDays(
  rawRule: Rule,
  master: number,
  nowDay: number
): Generator<number> {
  const rule = withDefaults(rawRule, calendarOf(master))
  const span = LONGEST[rule.freq] * rule.interval
  // Back by a month and a year too: the days of a period reach before its end
  const jump =
    rule.count === null
      ? Math.max(0, Math.floor((nowDay - 400 - master) / span) - 1)
      : 0
  for (let k = jump; k < jump + MAX_PERIODS; k += 1) {
    const [from, to] = periodOf(rule, master, k)
    if (from > nowDay + HORIZON_DAYS) return
    const days = periodDays(rule, from, to, master)
    // RFC 5545 3.3.10: the master always counts as the first occurrence
    yield* k === 0 && !days.includes(master) ? [master, ...days] : days
  }
}
