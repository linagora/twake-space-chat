import { type AnnouncedMeeting } from './meeting'
import { candidateDays } from './meetingDays'
import { type MeetingRecurrence } from './meetingRecurrenceContent'
import { parseRule, type Rule } from './meetingRule'
import { DAY_MS, instantOf, knownZone, localMsOf } from './meetingZone'

/** One occurrence of a meeting, as ISO instants. */
export interface Occurrence {
  start: string
  end: string
}

type Meeting = Pick<
  AnnouncedMeeting,
  'start' | 'end' | 'allDay' | 'timeZone' | 'recurrence'
>

interface Window {
  start: number
  end: number
}

interface Series {
  rule: Rule
  zone: string
  allDay: boolean
  /** The local day of the master and its time of day. */
  day: number
  timeMs: number
  durationMs: number
  recurrence: MeetingRecurrence
}

/**
 * The occurrence of `meeting` that is on at `now`, or the next one; null once
 * it is over for good. A series is expanded in the local time of the zone of
 * the event, so that its hours hold across the changes of time.
 *
 * A rule this does not support (see `parseRule`) reads as the master alone,
 * as a one-off: never a wrong date.
 */
export function occurrenceAt(meeting: Meeting, now: number): Occurrence | null {
  const master = {
    start: Date.parse(meeting.start),
    end: Date.parse(meeting.end)
  }
  const rule = meeting.recurrence && parseRule(meeting.recurrence.rrule)
  const found =
    meeting.recurrence && rule
      ? seriesOccurrence(
          seriesOf(meeting, meeting.recurrence, rule, master),
          now
        )
      : master
  return found && found.end > now
    ? {
        start: new Date(found.start).toISOString(),
        end: new Date(found.end).toISOString()
      }
    : null
}

function seriesOf(
  meeting: Meeting,
  recurrence: MeetingRecurrence,
  rule: Rule,
  master: Window
): Series {
  const zone = meeting.allDay ? 'UTC' : knownZone(meeting.timeZone)
  const local = localMsOf(master.start, zone)
  const day = Math.floor(local / DAY_MS)
  return {
    rule,
    zone,
    allDay: meeting.allDay,
    day,
    timeMs: meeting.allDay ? 0 : local - day * DAY_MS,
    durationMs: Math.max(0, master.end - master.start),
    recurrence
  }
}

/** The earliest of the rule's next occurrence and the changed ones, over after `now`. */
function seriesOccurrence(series: Series, now: number): Window | null {
  const moved = series.recurrence.overrides.flatMap(
    change => (change.cancelled ? [] : movedWindow(series, change)) ?? []
  )
  return [nextGenerated(series, now) ?? [], moved]
    .flat()
    .filter(found => found.end > now)
    .reduce<Window | null>(
      (best, found) => (best && best.start <= found.start ? best : found),
      null
    )
}

/** The occurrence of the rule on or after `now`, not left out nor changed. */
function nextGenerated(series: Series, now: number): Window | null {
  const { rule, recurrence } = series
  const left = new Set([
    ...recurrence.exdates,
    ...recurrence.overrides.map(change => change.recurrenceId)
  ])
  const until = rule.until === null ? Infinity : untilMs(series, rule.until)
  let remaining = rule.count ?? Infinity
  for (const day of candidateDays(rule, series.day, Math.floor(now / DAY_MS))) {
    if (remaining-- <= 0) return null
    // Over for sure whatever the zone: the zone is not asked for it
    if (day + 2 <= (now - series.durationMs) / DAY_MS) continue
    const found = windowOn(series, day)
    if (found.start > until) return null
    if (found.end > now && !left.has(keyOf(series, day))) return found
  }
  return null
}

function windowOn(series: Series, day: number): Window {
  const local = day * DAY_MS + series.timeMs
  const start = series.allDay ? local : instantOf(local, series.zone)
  return { start, end: start + series.durationMs }
}

/** The name Calendar gives an occurrence: `YYYY-MM-DD`, then `THH:mm:ss` unless all-day. */
function keyOf(series: Series, day: number): string {
  const date = new Date(day * DAY_MS).toISOString().slice(0, 10)
  return series.allDay
    ? date
    : `${date}T${new Date(series.timeMs).toISOString().slice(11, 19)}`
}

const LOCAL = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d):(\d\d))?$/

/** The parts of a date or local time, as milliseconds read as UTC; null if neither. */
function readLocal(text: string): { ms: number; timed: boolean } | null {
  const match = LOCAL.exec(text)
  if (match === null) return null
  const [year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0] = match
    .slice(1)
    .map(part => Number(part || 0))
  return {
    ms: Date.UTC(year, month - 1, day, hour, minute, second),
    timed: match[4] !== undefined
  }
}

/**
 * An hour of an exception as an instant. A timed series takes a local time, an
 * all-day one a date: anything else names no hour of it, NaN, never a made-up one.
 */
function instantOfText(series: Series, text: string): number {
  const local = readLocal(text)
  if (local === null || local.timed === series.allDay) return NaN
  return series.allDay ? local.ms : instantOf(local.ms, series.zone)
}

function movedWindow(
  series: Series,
  change: MeetingRecurrence['overrides'][number]
): Window | null {
  const start = instantOfText(series, change.start)
  const end = instantOfText(series, change.end)
  return start <= end ? { start, end } : null
}

const UNTIL = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/

/** UNTIL as an instant: UTC with a `Z`, else local; a day alone lasts to its end. */
function untilMs(series: Series, until: string): number {
  const match = UNTIL.exec(until)
  if (match === null) return NaN
  const [year = 0, month = 1, day = 1] = match.slice(1, 4).map(Number)
  const [hour, minute, second] =
    match[4] === undefined ? [23, 59, 59] : match.slice(4, 7).map(Number)
  const ms = Date.UTC(year, month - 1, day, hour, minute, second)
  return match[7] !== undefined || series.allDay
    ? ms
    : instantOf(ms, series.zone)
}
