export interface NotificationSchedule {
  enabled: boolean
  timezone: string
  days: number[]
  start: string
  end: string
}

export interface ScheduleChange {
  isWithin: boolean
  day: number
  time: string
  isToday: boolean
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_MINUTES = 24 * 60

const isDay = (day: unknown): day is number =>
  Number.isInteger(day) && (day as number) >= 1 && (day as number) <= 7

const daysOf = (days: unknown): number[] =>
  Array.isArray(days) ? days.filter(isDay) : []

const isTime = (time: unknown): time is string =>
  typeof time === 'string' && TIME.test(time)

const minutesOf = (time: string): number =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

const timeOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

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
  day: number
  minutes: number
}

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

function isWithinAt(
  schedule: NotificationSchedule,
  day: number,
  minutes: number
): boolean {
  const start = minutesOf(schedule.start)
  const end = minutesOf(schedule.end)
  const isListed = schedule.days.includes(day)
  if (end > start) return isListed && minutes >= start && minutes < end
  const dayBefore = day === 1 ? 7 : day - 1
  return (
    (isListed && minutes >= start) ||
    (schedule.days.includes(dayBefore) && minutes < end)
  )
}

export function isWithinSchedule(
  schedule: NotificationSchedule | null,
  now: Date
): boolean {
  if (!schedule?.enabled) return true
  const wall = wallTime(schedule.timezone, now)
  return wall === null || isWithinAt(schedule, wall.day, wall.minutes)
}

export function nextScheduleChange(
  schedule: NotificationSchedule,
  now: Date
): ScheduleChange | null {
  const wall = wallTime(schedule.timezone, now)
  if (wall === null) return null
  const isWithin = isWithinAt(schedule, wall.day, wall.minutes)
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
