import { type Contact } from './contact'
import { type MeetingContent } from './extensions'

/** Past this, the link may be longer than a server takes: nobody is prefilled. */
export const MAX_PREFILLED_ATTENDEES = 50

export interface MeetingAttendees {
  emails: readonly string[]
  /** The other members left out of the form. */
  missingCount: number
}

/**
 * Who a meeting of a room invites: its other people, by the first address the
 * address book has for them. A bot is nobody to invite.
 */
export function pickAttendees(
  members: readonly { userId: string; isBot: boolean }[],
  addressBook: readonly Contact[],
  ownUserId: string
): MeetingAttendees {
  const people = members.filter(
    member => member.userId !== ownUserId && !member.isBot
  )
  const emailOf = new Map(
    addressBook.map(contact => [contact.userId, contact.emails.at(0)])
  )
  const emails = people.flatMap(({ userId }) => emailOf.get(userId) ?? [])
  return emails.length > MAX_PREFILLED_ATTENDEES
    ? { emails: [], missingCount: people.length }
    : { emails, missingCount: people.length - emails.length }
}

/** The page of Twake Calendar that opens its form for a new event. */
export function newEventUrl(
  calendarUrl: string,
  emails: readonly string[]
): string {
  const query = new URLSearchParams(
    emails.map(email => ['attendee', email])
  ).toString()
  return `${calendarUrl}/newEvent${query ? `?${query}` : ''}`
}

/** The event Twake Calendar created, as its intent gives it back (D672). */
export interface CreatedMeeting {
  uid: string
  title: string
  /** ISO 8601; midnight UTC for an all-day event, its end excluded. */
  start: string
  end: string
  allDay: boolean
  /** The zone the event was set in, the one its hours are given in. */
  timeZone: string
  videoConferenceUrl: string | null
  /** The event in Calendar. */
  url: string | null
}

/**
 * The event the intent of Calendar gives back, read as untrusted; null for
 * anything else: nothing (closed without saving), or a result of another
 * shape. Its links are kept only as web links, one line each.
 */
export function readCreatedMeeting(value: unknown): CreatedMeeting | null {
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

/** The longest title a card shows: any client can send the key. */
const MAX_TITLE_LENGTH = 200

/** The meeting as the key of a message carries it. */
export function toMeetingContent(meeting: CreatedMeeting): MeetingContent {
  return {
    uid: meeting.uid,
    title: meeting.title,
    start: meeting.start,
    end: meeting.end,
    all_day: meeting.allDay,
    time_zone: meeting.timeZone,
    video_conference_url: meeting.videoConferenceUrl,
    url: meeting.url
  }
}

/**
 * The key of a message, read as untrusted (any member can send it); null
 * when it is no meeting. The title is cut, a meeting ends no earlier than it
 * starts, the links are web links.
 */
export function readMeetingContent(value: unknown): CreatedMeeting | null {
  if (!isRecord(value)) return null
  const meeting = readCreatedMeeting({
    ...value,
    title:
      typeof value.title === 'string'
        ? value.title.slice(0, MAX_TITLE_LENGTH)
        : value.title,
    allDay: value.all_day,
    timeZone: value.time_zone,
    videoConferenceUrl: value.video_conference_url
  })
  return meeting && Date.parse(meeting.start) <= Date.parse(meeting.end)
    ? meeting
    : null
}

/**
 * The message the room gets: the title, the date and hours in the language of
 * the sender, then the links the meeting has, one per line. The readers of a
 * room are not all in one zone: the hours are those of the zone the meeting
 * was set in, named (« 11:00 AM – 12:00 PM GMT+1 »).
 *
 * @param senderZone - the zone of the sender's browser, used when Calendar
 *   gives no zone or one `Intl` does not know
 */
export function meetingMessageText(
  meeting: CreatedMeeting,
  lang: string,
  senderZone: string
): string {
  return [
    // Never the title first: one starting with « / » would read as a command
    `📅 ${meeting.title}`,
    meetingWhen(meeting, lang, knownZone(meeting.timeZone) ?? senderZone),
    meeting.videoConferenceUrl,
    meeting.url
  ]
    .filter(line => line !== null)
    .join('\n')
}

/**
 * The date and hours of a meeting, one line, in the zone asked for (the
 * message: the meeting's own; the card: the reader's); the one day of an
 * all-day meeting, never its hours.
 */
export function meetingWhen(
  meeting: CreatedMeeting,
  lang: string,
  timeZone: string
): string {
  const start = new Date(meeting.start)
  const end = new Date(meeting.end)
  return meeting.allDay
    ? allDayRange(lang, start, end)
    : new Intl.DateTimeFormat(lang, {
        // `dateStyle`/`timeStyle` refuse `timeZoneName`: the fields, then
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZoneName: 'short',
        timeZone
      }).formatRange(start, end)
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

/** The zone if `Intl` knows it (it throws on an empty or unknown one). */
function knownZone(timeZone: string): string | null {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone })
    return timeZone
  } catch {
    return null
  }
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

/**
 * Only a web link goes into the message, as the browser writes it: `URL`
 * drops line breaks and encodes spaces, so a link is always one line.
 */
function linkOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.href
      : null
  } catch {
    return null
  }
}
