import { type Contact } from './contact'
import { type MeetingContent } from './extensions'
import {
  isDate,
  isRecord,
  linkOf,
  nameOf,
  textOf,
  textOrNull
} from './meetingFields'
import {
  type MeetingRecurrence,
  readRecurrence,
  toRecurrenceContent
} from './meetingRecurrenceContent'
import { parseMatrixUserId } from './roomManagement'

export { meetingMessageText } from './meetingMessageText'

export const MAX_PREFILLED_ATTENDEES = 50

export interface MeetingAttendees {
  emails: readonly string[]
  missingCount: number
}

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

export function newEventUrl(
  calendarUrl: string,
  emails: readonly string[]
): string {
  const query = new URLSearchParams(
    emails.map(email => ['attendee', email])
  ).toString()
  return `${calendarUrl}/newEvent${query ? `?${query}` : ''}`
}

export interface MeetingEvent {
  uid: string
  title: string
  start: string
  end: string
  allDay: boolean
  timeZone: string
  videoConferenceUrl: string | null
  url: string | null
  recurrence?: MeetingRecurrence | null
}

export interface CalendarAttendee {
  email: string
  name: string | null
}

export interface MeetingAttendee {
  userId: string | null
  name: string | null
}

export interface CreatedMeeting extends MeetingEvent {
  attendees: readonly CalendarAttendee[]
}

export interface AnnouncedMeeting extends MeetingEvent {
  attendees: readonly MeetingAttendee[]
}

const MAX_ATTENDEES = 100

export function readCreatedMeeting(value: unknown): CreatedMeeting | null {
  const event = readEvent(value)
  return event && { ...event, attendees: attendeesOf(value, calendarAttendee) }
}

function readEvent(value: unknown): MeetingEvent | null {
  if (!isRecord(value)) return null
  const { title, start, end } = value
  if (typeof title !== 'string' || !isDate(start) || !isDate(end)) return null
  const recurrence = readRecurrence(value.recurrence)
  return {
    uid: textOf(value.uid),
    title,
    start,
    end,
    allDay: value.allDay === true,
    timeZone: textOf(value.timeZone),
    videoConferenceUrl: linkOf(value.videoConferenceUrl),
    url: linkOf(value.url),
    ...(recurrence && { recurrence })
  }
}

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
    attendees: attendees.map(attendee => ({
      userId: userIdOf.get(attendee.email.toLowerCase()) ?? null,
      name: nameOf(attendee.name)
    }))
  }
}

const MAX_TITLE_LENGTH = 200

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
    })),
    ...toRecurrenceContent(meeting.recurrence)
  }
}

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

export function zoneCity(timeZone: string): string | null {
  const [area, ...rest] = timeZone.split('/')
  return rest.length === 0 || area === 'Etc'
    ? null
    : (rest.at(-1) ?? '').replaceAll('_', ' ')
}

function allDayRange(lang: string, start: Date, end: Date): string {
  const lastDay = new Date(Math.max(start.getTime(), end.getTime() - DAY_MS))
  return new Intl.DateTimeFormat(lang, {
    dateStyle: 'full',
    timeZone: 'UTC'
  }).formatRange(start, lastDay)
}

export function knownZone(timeZone: string): string | null {
  try {
    new Intl.DateTimeFormat(undefined, { timeZone })
    return timeZone
  } catch {
    return null
  }
}

function attendeesOf<T>(
  value: unknown,
  read: (attendee: Record<string, unknown>) => T | null
): T[] {
  const list: unknown = isRecord(value) ? value.attendees : null
  if (!Array.isArray(list)) return []
  return list.slice(0, MAX_ATTENDEES).flatMap((attendee: unknown) => {
    const read_ = isRecord(attendee) ? read(attendee) : null
    return read_ === null ? [] : [read_]
  })
}

function calendarAttendee(
  attendee: Record<string, unknown>
): CalendarAttendee | null {
  const { email } = attendee
  return typeof email === 'string' && email !== ''
    ? { email, name: textOrNull(attendee.name) }
    : null
}

function announcedAttendee(attendee: Record<string, unknown>): MeetingAttendee {
  const userId = attendee.user_id
  return {
    userId: typeof userId === 'string' ? parseMatrixUserId(userId) : null,
    name: nameOf(textOrNull(attendee.name))
  }
}
