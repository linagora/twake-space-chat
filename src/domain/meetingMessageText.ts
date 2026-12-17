import {
  type AnnouncedMeeting,
  type CreatedMeeting,
  knownZone,
  meetingWhen
} from './meeting'
import { occurrenceAt } from './meetingRecurrence'

export function meetingMessageText(
  meeting: CreatedMeeting | AnnouncedMeeting,
  lang: string,
  senderZone: string
): string {
  const found = occurrenceAt(meeting, Date.now())
  return [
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
