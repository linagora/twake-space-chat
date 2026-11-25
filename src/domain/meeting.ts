import { type Contact } from './contact'
import { type MeetingContent } from './extensions'
import { parseMatrixUserId } from './roomManagement'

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

/** A meeting of Twake Calendar, whoever it invites. */
export interface MeetingEvent {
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

/** An attendee as Calendar gives it back: by address, never sent to a room. */
export interface CalendarAttendee {
  email: string
  name: string | null
}

/**
 * An attendee as a room is told of it: by Matrix id, null when the address
 * book did not know them, and a name; never an address, which every member
 * of the room would read.
 */
export interface MeetingAttendee {
  userId: string | null
  name: string | null
}

/** The event Twake Calendar created, as its intent gives it back (D672). */
export interface CreatedMeeting extends MeetingEvent {
  /** Every attendee, the organizer too, as Calendar counts them. */
  attendees: readonly CalendarAttendee[]
}

/** The meeting a message announces (D769): its attendees by Matrix id. */
export interface AnnouncedMeeting extends MeetingEvent {
  attendees: readonly MeetingAttendee[]
}

/** Past this, a list is a wall of avatars: any client can send one. */
const MAX_ATTENDEES = 100

/**
 * The event the intent of Calendar gives back, read as untrusted; null for
 * anything else: nothing (closed without saving), or a result of another
 * shape. Its links are kept only as web links, one line each; an attendee
 * without an address is dropped.
 */
export function readCreatedMeeting(value: unknown): CreatedMeeting | null {
  const event = readEvent(value)
  return event && { ...event, attendees: attendeesOf(value, calendarAttendee) }
}

/** The fields every meeting has, read as untrusted; null if no meeting. */
function readEvent(value: unknown): MeetingEvent | null {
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
 * The meeting as the room is told of it: each attendee by the Matrix id the
 * address book gives to any of their addresses, whatever its case, and a
 * name that holds no address; never the address itself. An empty book (no
 * ToM, or unreadable) names nobody by an id.
 */
export function announceMeeting(
  meeting: CreatedMeeting,
  addressBook: readonly Contact[]
): AnnouncedMeeting {
  const userIdOf = new Map(
    addressBook.flatMap(contact =>
      contact.emails.map(email => [email.toLowerCase(), contact.userId])
    )
  )
  const { attendees, ...event } = meeting
  return {
    ...event,
    // Field by field: nothing else of Calendar's record goes out
    attendees: attendees.map(attendee => ({
      userId: userIdOf.get(attendee.email.toLowerCase()) ?? null,
      name: nameOf(attendee.name)
    }))
  }
}

/** The longest title a card shows: any client can send the key. */
const MAX_TITLE_LENGTH = 200

/** The meeting as the key of a message carries it. */
export function toMeetingContent(meeting: AnnouncedMeeting): MeetingContent {
  return {
    uid: meeting.uid,
    title: meeting.title,
    start: meeting.start,
    end: meeting.end,
    all_day: meeting.allDay,
    time_zone: meeting.timeZone,
    video_conference_url: meeting.videoConferenceUrl,
    url: meeting.url,
    attendees: meeting.attendees.map(({ userId, name }) => ({
      user_id: userId,
      name
    }))
  }
}

/**
 * The key of a message, read as untrusted (any member can send it); null
 * when it is no meeting. The title is cut, a meeting ends no earlier than it
 * starts, the links are web links; an attendee keeps a valid Matrix id and a
 * name without an address, at most 100 of them (none in a key of v1).
 */
export function readMeetingContent(value: unknown): AnnouncedMeeting | null {
  if (!isRecord(value)) return null
  const meeting = readEvent({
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
    ? { ...meeting, attendees: attendeesOf(value, announcedAttendee) }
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
  meeting: CreatedMeeting | AnnouncedMeeting,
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
  meeting: Pick<MeetingEvent, 'start' | 'end' | 'allDay'>,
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
 * What the card of a meeting says of when it is (design « B modified »): a
 * short line « Samedi 21 nov. · 10:00 – 11:00 » (weekday, day, short month,
 * no year, the hours in `timeZone`, that of the reader), and that zone on a
 * line of its own: `zone` is its offset on the day of the meeting
 * (« UTC+1 »); the screen adds the city (`zoneCity`) in its own words.
 * An all-day meeting gives its days and no zone. The text of the message
 * stays `meetingWhen`.
 */
export function meetingCardWhen(
  meeting: Pick<MeetingEvent, 'start' | 'end' | 'allDay'>,
  lang: string,
  timeZone: string
): { when: string; zone: string | null } {
  const start = new Date(meeting.start)
  const end = new Date(meeting.end)
  const dayOptions: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    day: 'numeric',
    month: 'short'
  }
  if (meeting.allDay) {
    const lastDay = new Date(Math.max(start.getTime(), end.getTime() - DAY_MS))
    const days = new Intl.DateTimeFormat(lang, {
      ...dayOptions,
      timeZone: 'UTC'
    }).formatRange(start, lastDay)
    return { when: capitalized(days), zone: null }
  }
  const day = new Intl.DateTimeFormat(lang, { ...dayOptions, timeZone }).format(
    start
  )
  const hours = new Intl.DateTimeFormat(lang, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone
  }).formatRange(start, end)
  return {
    when: `${capitalized(day)} · ${hours}`,
    zone: zoneOffset(lang, timeZone, start)
  }
}

/**
 * The month and day of the date tile of a meeting: the day it starts for the
 * reader (`timeZone`), an all-day meeting read in UTC, the same everywhere.
 */
export function meetingTile(
  meeting: Pick<MeetingEvent, 'start' | 'allDay'>,
  lang: string,
  timeZone: string
): { month: string; day: string } {
  const start = new Date(meeting.start)
  const part = (options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(lang, {
      ...options,
      timeZone: meeting.allDay ? 'UTC' : timeZone
    }).format(start)
  return { month: part({ month: 'short' }), day: part({ day: 'numeric' }) }
}

function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1)
}

/** « UTC+1 » (« GMT » at zero) of the zone at `at`. */
function zoneOffset(lang: string, timeZone: string, at: Date): string {
  return (
    new Intl.DateTimeFormat(lang, {
      hour: 'numeric',
      timeZone,
      timeZoneName: 'shortOffset'
    })
      .formatToParts(at)
      .find(part => part.type === 'timeZoneName')?.value ?? ''
  )
}

/**
 * The city of an IANA zone: its last segment, `_` as a space
 * (`America/New_York`: « New York »); null for a zone with none (`UTC`,
 * `Etc/GMT+2`).
 */
export function zoneCity(timeZone: string): string | null {
  const [area, ...rest] = timeZone.split('/')
  return rest.length === 0 || area === 'Etc'
    ? null
    : (rest.at(-1) ?? '').replaceAll('_', ' ')
}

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

/**
 * The attendees of a record, the first 100, each read by `read` (null:
 * dropped); none when it lists none.
 */
function attendeesOf<T>(
  value: unknown,
  read: (attendee: Record<string, unknown>) => T | null
): T[] {
  const list: unknown = isRecord(value) ? value.attendees : null
  if (!Array.isArray(list)) return []
  // Cut first: any client can send a list of any length
  return list.slice(0, MAX_ATTENDEES).flatMap((attendee: unknown) => {
    const read_ = isRecord(attendee) ? read(attendee) : null
    return read_ === null ? [] : [read_]
  })
}

/** An attendee of Calendar: kept only with an address. */
function calendarAttendee(
  attendee: Record<string, unknown>
): CalendarAttendee | null {
  const { email } = attendee
  return typeof email === 'string' && email !== ''
    ? { email, name: textOrNull(attendee.name) }
    : null
}

/** An attendee of the key: its Matrix id if valid, its name, nothing else. */
function announcedAttendee(attendee: Record<string, unknown>): MeetingAttendee {
  const userId = attendee.user_id
  return {
    userId: typeof userId === 'string' ? parseMatrixUserId(userId) : null,
    name: nameOf(textOrNull(attendee.name))
  }
}

/** Something then « @ » then something: an address, in a name or alone. */
const ADDRESS = /[^\s@]+@[^\s@]+/

/** A name that holds no address (Calendar gives it as the name of some). */
function nameOf(name: string | null): string | null {
  return name !== null && !ADDRESS.test(name) ? name : null
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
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
