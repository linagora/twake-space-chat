import { type AnnouncedMeeting } from './meeting'
import { occurrenceAt } from './meetingRecurrence'

/**
 * A meeting associated with a room: one state event `app.twake.chat.meeting`,
 * `id` its opaque state key. `meeting` is null when its details cannot be
 * read (an encrypted card redacted, missing or not decrypted): it is still
 * listed, so that it can be removed.
 */
export interface RoomMeeting {
  id: string
  meeting: AnnouncedMeeting | null
}

/** The meetings of a room, and whether the user may change them. */
export interface RoomMeetings {
  meetings: readonly RoomMeeting[]
  canChange: boolean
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

/** A meeting whose details can be read. */
type ReadableMeeting = RoomMeeting & { meeting: AnnouncedMeeting }

function isReadable(entry: RoomMeeting): entry is ReadableMeeting {
  return entry.meeting !== null
}

/** The readable meeting and its occurrence on or next at `now` (null: over). */
function withOccurrence(
  entry: ReadableMeeting,
  now: number
): { entry: ReadableMeeting; start: string; end: string } | null {
  const found = occurrenceAt(entry.meeting, now)
  return found && { entry, ...found }
}

/** The readable meetings not yet ended at `now`, the soonest occurrence first. */
function notEnded(
  meetings: readonly RoomMeeting[],
  now: number
): ReadableMeeting[] {
  return meetings
    .filter(isReadable)
    .flatMap(entry => withOccurrence(entry, now) ?? [])
    .toSorted((a, b) => Date.parse(a.start) - Date.parse(b.start))
    .map(({ entry }) => entry)
}

/** Those whose details cannot be read, in the order of the room. */
const unreadable = (meetings: readonly RoomMeeting[]): RoomMeeting[] =>
  meetings.filter(entry => !isReadable(entry))

/**
 * The meetings not yet ended at `now`, the soonest first; those whose details
 * cannot be read come last, in the order of the room.
 */
export function upcomingMeetings(
  meetings: readonly RoomMeeting[],
  now: number
): RoomMeeting[] {
  return [...notEnded(meetings, now), ...unreadable(meetings)]
}

/**
 * Every meeting, as « See all » lists them: those not yet ended at `now`, the
 * soonest first, then those ended, the most recently ended first, then those
 * whose details cannot be read, in the order of the room.
 */
export function allMeetings(
  meetings: readonly RoomMeeting[],
  now: number
): RoomMeeting[] {
  const ended = meetings
    .filter(isReadable)
    .filter(entry => occurrenceAt(entry.meeting, now) === null)
    .toSorted((a, b) => lastEnd(b) - lastEnd(a))
  return [...notEnded(meetings, now), ...ended, ...unreadable(meetings)]
}

/** The end of the master: the last one a series is known to have ended on. */
const lastEnd = (entry: ReadableMeeting): number =>
  Date.parse(entry.meeting.end)

/** Whether an occurrence of the meeting is on at `now`. */
export function isMeetingOn(meeting: AnnouncedMeeting, now: number): boolean {
  const found = occurrenceAt(meeting, now)
  return found !== null && Date.parse(found.start) <= now
}
