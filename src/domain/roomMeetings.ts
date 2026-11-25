import { type AnnouncedMeeting } from './meeting'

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

/** A meeting whose details can be read. */
type ReadableMeeting = RoomMeeting & { meeting: AnnouncedMeeting }

function isReadable(entry: RoomMeeting): entry is ReadableMeeting {
  return entry.meeting !== null
}

const endOf = (entry: ReadableMeeting): number => Date.parse(entry.meeting.end)

/** The readable meetings not yet ended at `now`, the soonest first. */
function notEnded(
  meetings: readonly RoomMeeting[],
  now: number
): ReadableMeeting[] {
  return meetings
    .filter(isReadable)
    .filter(entry => endOf(entry) > now)
    .toSorted(
      (a, b) => Date.parse(a.meeting.start) - Date.parse(b.meeting.start)
    )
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
    .filter(entry => endOf(entry) <= now)
    .toSorted((a, b) => endOf(b) - endOf(a))
  return [...notEnded(meetings, now), ...ended, ...unreadable(meetings)]
}

/** Whether the meeting is on at `now`: from its start, until its end. */
export function isMeetingOn(meeting: AnnouncedMeeting, now: number): boolean {
  return Date.parse(meeting.start) <= now && now < Date.parse(meeting.end)
}
