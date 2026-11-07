// The form of Twake Calendar framed in Chat (Dxxx): its address, the
// messages it posts (`twake-calendar:*`, the contract agreed with Calendar)
// and the message the room gets for the meeting created.
import { newEventUrl } from './meeting'

/** The event Calendar created, as its `event-created` message gives it. */
export interface CreatedMeeting {
  uid: string
  title: string
  /** ISO 8601; midnight UTC for an all-day event, its end excluded. */
  start: string
  end: string
  allDay: boolean
  /** The zone the event was written in; the message uses the reader's. */
  timeZone: string
  videoConferenceUrl: string | null
  /** The event in Calendar. */
  url: string | null
}

export type CalendarMessage =
  | { kind: 'ready' }
  | { kind: 'closed' }
  | { kind: 'login-required' }
  | { kind: 'event-created'; event: CreatedMeeting }

const MESSAGES_WITHOUT_DATA = new Map<unknown, CalendarMessage>([
  ['twake-calendar:ready', { kind: 'ready' }],
  ['twake-calendar:closed', { kind: 'closed' }],
  ['twake-calendar:login-required', { kind: 'login-required' }]
])

/** The embedded form of Calendar for a new event, `attendee` as `/newEvent`. */
export function embedNewEventUrl(
  calendarUrl: string,
  emails: readonly string[]
): string {
  return newEventUrl(`${calendarUrl}/embed`, emails)
}

/**
 * What a message of the frame of Calendar says; null for anything else. The
 * caller checks its origin and source first: this reads only its data.
 */
export function readCalendarMessage(data: unknown): CalendarMessage | null {
  if (!isRecord(data)) return null
  if (data.type !== 'twake-calendar:event-created') {
    return MESSAGES_WITHOUT_DATA.get(data.type) ?? null
  }
  const event = readEvent(data.event)
  return event ? { kind: 'event-created', event } : null
}

function readEvent(value: unknown): CreatedMeeting | null {
  if (!isRecord(value)) return null
  const { title, start, end } = value
  if (typeof title !== 'string' || !isDate(start) || !isDate(end)) return null
  return {
    uid: textOf(value.uid),
    title,
    start,
    end,
    allDay: value.allDay === true,
    timeZone: textOf(value.timeZone),
    videoConferenceUrl: linkOf(value.videoConferenceUrl),
    url: linkOf(value.url)
  }
}

/**
 * The message the room gets: the title, the date and hours in the language
 * and zone of the reader, then the links the meeting has, one per line.
 */
export function meetingMessageText(
  meeting: CreatedMeeting,
  lang: string,
  timeZone: string
): string {
  const start = new Date(meeting.start)
  return [
    // Never the title first: one starting with « / » would read as a command
    `📅 ${meeting.title}`,
    meeting.allDay
      ? allDayRange(lang, start, new Date(meeting.end))
      : new Intl.DateTimeFormat(lang, {
          dateStyle: 'full',
          timeStyle: 'short',
          timeZone
        }).formatRange(start, new Date(meeting.end)),
    meeting.videoConferenceUrl,
    meeting.url
  ]
    .filter(line => line !== null)
    .join('\n')
}

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The days of an all-day event, the same everywhere: read in UTC, where
 * Calendar puts them at midnight, its end excluded (RFC 5545): one day reads
 * as a single date.
 */
function allDayRange(lang: string, start: Date, end: Date): string {
  const lastDay = new Date(Math.max(start.getTime(), end.getTime() - DAY_MS))
  return new Intl.DateTimeFormat(lang, {
    dateStyle: 'full',
    timeZone: 'UTC'
  }).formatRange(start, lastDay)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** A date `new Date` reads: formatting an invalid one throws. */
function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** Only a web link goes into the message. */
function linkOf(value: unknown): string | null {
  return typeof value === 'string' && /^https?:\/\//i.test(value) ? value : null
}
