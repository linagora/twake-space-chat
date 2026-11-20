/**
 * The notification schedule of the account (D764): notifications are on
 * inside [start, end) of a listed day, read in the wall time of `timezone`;
 * outside, a module of Synapse turns the master push rule on. An end at or
 * before the start spans midnight and belongs to the day it starts (equal:
 * the whole 24 h). The client only reads and writes it: it never silences
 * anything by itself.
 */
export interface NotificationSchedule {
  enabled: boolean
  /** IANA zone, the one of the browser at the last save. */
  timezone: string
  /** ISO days, 1 = Monday .. 7 = Sunday; never empty. */
  days: number[]
  /** "HH:MM", 24 h. */
  start: string
  end: string
}

/** Where the hours change next, in the wall time of the schedule. */
export interface ScheduleChange {
  /** Whether notifications are on now. */
  isWithin: boolean
  /** The ISO day of the change. */
  day: number
  /** "HH:MM". */
  time: string
  /** The change comes before midnight of today. */
  isToday: boolean
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_MINUTES = 24 * 60

const isDay = (day: unknown): day is number =>
  Number.isInteger(day) && (day as number) >= 1 && (day as number) <= 7

/** The ISO days of the list, the others dropped, as the module does (D764). */
const daysOf = (days: unknown): number[] =>
  Array.isArray(days) ? days.filter(isDay) : []

const isTime = (time: unknown): time is string =>
  typeof time === 'string' && TIME.test(time)

const minutesOf = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

const timeOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

/**
 * The schedule in the content of its account data; null when absent or
 * malformed (the module ignores it too). Unknown days are dropped; no
 * day left is no schedule (D764).
 * Fields of a later version are left aside.
 */
export function readNotificationSchedule(
  content: unknown
): NotificationSchedule | null {
  if (typeof content !== 'object' || content === null) return null
  const { enabled, timezone, days, start, end } = content as Record<
    string,
    unknown
  >
  const listed = daysOf(days)
  if (typeof enabled !== 'boolean' || typeof timezone !== 'string') return null
  if (listed.length === 0 || !isTime(start) || !isTime(end)) return null
  return { enabled, timezone, days: listed, start, end }
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

interface WallTime {
  /** ISO day. */
  day: number
  /** Minute of the day. */
  minutes: number
}

/**
 * The ISO day and the minute of the day of `now` on the clocks of
 * `timezone` (summer time followed); null for a zone unknown here.
 */
function wallTime(timezone: string, now: Date): WallTime | null {
  let format: Intl.DateTimeFormat
  try {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
  } catch (error) {
    // An unknown zone: no schedule to follow; anything else is a bug
    if (error instanceof RangeError) return null
    throw error
  }
  const parts = format.formatToParts(now)
  const part = (type: string): string =>
    parts.find(item => item.type === type)?.value ?? ''
  return {
    day: WEEKDAYS.indexOf(part('weekday')) + 1,
    minutes: Number(part('hour')) * 60 + Number(part('minute'))
  }
}

/** Whether that wall time (ISO day, minute of the day) is inside the hours. */
function isWithinAt(
  schedule: NotificationSchedule,
  day: number,
  minutes: number
): boolean {
  const start = minutesOf(schedule.start)
  const end = minutesOf(schedule.end)
  const isListed = schedule.days.includes(day)
  if (end > start) return isListed && minutes >= start && minutes < end
  // Over midnight: the evening of a listed day, or the morning after one
  const dayBefore = day === 1 ? 7 : day - 1
  return (
    (isListed && minutes >= start) ||
    (schedule.days.includes(dayBefore) && minutes < end)
  )
}

/**
 * Whether notifications are on at `now`. No schedule, one turned off or one
 * whose zone the browser does not know: always on, never silenced by an error.
 */
export function isWithinSchedule(
  schedule: NotificationSchedule | null,
  now: Date
): boolean {
  if (!schedule?.enabled) return true
  const wall = wallTime(schedule.timezone, now)
  return wall === null || isWithinAt(schedule, wall.day, wall.minutes)
}

/**
 * When the hours change next after `now`, for the line under the switch;
 * null when they never change (on all week) or the zone is unknown.
 */
export function nextScheduleChange(
  schedule: NotificationSchedule,
  now: Date
): ScheduleChange | null {
  const wall = wallTime(schedule.timezone, now)
  if (wall === null) return null
  const isWithin = isWithinAt(schedule, wall.day, wall.minutes)
  // ponytail: a walk minute by minute over a week of wall time (10 080
  // steps, well under a millisecond); edges per day if it ever shows
  for (let step = 1; step <= 7 * DAY_MINUTES; step += 1) {
    const at = wall.minutes + step
    const offset = Math.floor(at / DAY_MINUTES)
    const day = ((wall.day - 1 + offset) % 7) + 1
    const minutes = at % DAY_MINUTES
    if (isWithinAt(schedule, day, minutes) !== isWithin) {
      return { isWithin, day, time: timeOf(minutes), isToday: offset === 0 }
    }
  }
  return null
}
