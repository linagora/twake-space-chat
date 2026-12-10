import { type RoomMeeting } from './roomMeetings'

// What a record read as untrusted is made of: texts, dates, links.

/** Something then « @ » then something: an address, in a name or alone. */
const ADDRESS = /[^\s@]+@[^\s@]+/

/** A name that holds no address (Calendar gives it as the name of some). */
export function nameOf(name: string | null): string | null {
  return name !== null && !ADDRESS.test(name) ? name : null
}

export function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** A date `new Date` reads: formatting an invalid one throws. */
export function isDate(value: unknown): value is string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value))
}

export function textOf(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/**
 * Only a web link goes into the message, as the browser writes it: `URL`
 * drops line breaks and encodes spaces, so a link is always one line.
 */
export function linkOf(value: unknown): string | null {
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

/**
 * Whether a meeting of Calendar (by its non-empty uid) is already one of the
 * `meetings` of the room: the one rule of « Associate with the room » on a
 * card and of picking an event in the calendar.
 */
export function hasMeetingUid(
  meetings: readonly RoomMeeting[],
  uid: string | undefined
): boolean {
  return !!uid && meetings.some(entry => entry.meeting?.uid === uid)
}
