import {
  type AnnouncedMeeting,
  type CreatedMeeting,
  knownZone,
  meetingWhen
} from './meeting'
import { occurrenceAt } from './meetingRecurrence'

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
  // A series says its occurrence on or next, not its master's day (months old)
  const found = occurrenceAt(meeting, Date.now())
  return [
    // Never the title first: one starting with « / » would read as a command
    `📅 ${meeting.title}`,
    meetingWhen(
      found ? { ...meeting, ...found } : meeting,
      lang,
      knownZone(meeting.timeZone) ?? senderZone
    ),
    meeting.videoConferenceUrl,
    meeting.url
  ]
    .filter(line => line !== null)
    .join('\n')
}
