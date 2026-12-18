import { type AnnouncedMeeting } from './meeting'
import { hasMeetingUid } from './meetingFields'
import { occurrenceAt } from './meetingRecurrence'

export { hasMeetingUid }

export interface RoomMeeting {
  id: string
  meeting: AnnouncedMeeting | null
}

export interface RoomMeetings {
  meetings: readonly RoomMeeting[]
  canChange: boolean
}

type ReadableMeeting = RoomMeeting & { meeting: AnnouncedMeeting }

function isReadable(entry: RoomMeeting): entry is ReadableMeeting {
  return entry.meeting !== null
}

function withOccurrence(
  entry: ReadableMeeting,
  now: number
): { entry: ReadableMeeting; start: string; end: string } | null {
  const found = occurrenceAt(entry.meeting, now)
  return found && { entry, ...found }
}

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

const unreadable = (meetings: readonly RoomMeeting[]): RoomMeeting[] =>
  meetings.filter(entry => !isReadable(entry))

export function upcomingMeetings(
  meetings: readonly RoomMeeting[],
  now: number
): RoomMeeting[] {
  return [...notEnded(meetings, now), ...unreadable(meetings)]
}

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

const lastEnd = (entry: ReadableMeeting): number =>
  Date.parse(entry.meeting.end)

export function isMeetingOn(meeting: AnnouncedMeeting, now: number): boolean {
  const found = occurrenceAt(meeting, now)
  return found !== null && Date.parse(found.start) <= now
}
