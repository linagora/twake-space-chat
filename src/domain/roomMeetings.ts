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

/**
 * The meetings not yet ended at `now`, the soonest first; those whose details
 * cannot be read come last, in the order of the room.
 */
export function upcomingMeetings(
  meetings: readonly RoomMeeting[],
  now: number
): RoomMeeting[] {
  const dated = meetings.filter(
    (entry): entry is { id: string; meeting: AnnouncedMeeting } =>
      entry.meeting !== null && Date.parse(entry.meeting.end) > now
  )
  return [
    ...dated.toSorted(
      (a, b) => Date.parse(a.meeting.start) - Date.parse(b.meeting.start)
    ),
    ...meetings.filter(entry => entry.meeting === null)
  ]
}

/** Whether the meeting is on at `now`: from its start, until its end. */
export function isMeetingOn(meeting: AnnouncedMeeting, now: number): boolean {
  return Date.parse(meeting.start) <= now && now < Date.parse(meeting.end)
}
