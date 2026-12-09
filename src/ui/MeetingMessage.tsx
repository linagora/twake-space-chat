import { useQuery } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import { Avatar } from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import {
  type AnnouncedMeeting,
  meetingCardWhen,
  meetingTile,
  zoneCity
} from '@/domain/meeting'
import { occurrenceAt } from '@/domain/meetingRecurrence'
import { type RoomMemberDetail } from '@/domain/roomManagement'
import { MeetingCard } from '@/ds/MeetingCard/MeetingCard'

import { notifyMessage, notifyMessageFailed } from './MessageDialogs'
import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { membersQuery } from './queries'
import { useI18n } from './useI18n'
import { useMeetingAnswer } from './useMeetingAnswer'

/**
 * The meeting of Twake Calendar a message announces (D769), as its card, in
 * place of its text and of the preview of its links.
 *
 * How it works: reads the language of the reader and the zone of the
 * browser (`Intl`) at render, so the tile, the day line and the zone are the
 * reader's (`meetingCardWhen`); an all-day meeting is read in UTC. A link gets the
 * label that vouches for it (« Join », « See in your
 * Calendar ») only on the origin of Meet or of Calendar of the deployment:
 * any member can send the meeting, any other link shows its host, and a
 * video link not of Meet is a plain link, never the orange join. The join
 * goes through `openCallInTwakeSpace`, as a link to Meet in a text does.
 * Who is invited shows as avatars and a count (D775): one with a Matrix id
 * as the room knows that member (TanStack Query, the members of the room),
 * else by the name of the key. A reader whose own Matrix id is among them,
 * who did not send it, gets « Yes » / « No » with the stack of the
 * workplace (`useMeetingAnswer`). A series shows its occurrence on or next
 * (`occurrenceShown`), no recurring label.
 *
 * Used by: MessageItem.
 */
export function MeetingMessage({
  roomId,
  meeting,
  isOwn
}: {
  roomId: string
  meeting: AnnouncedMeeting
  /** Sent by the reader: the organizer, who answers nothing. */
  isOwn: boolean
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey, userId, twakeCalendarUrl } = useChatApp()
  const readerZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  // The day on the tile: the one « When » starts on
  // A series: its occurrence on or next, not its master
  const shown = occurrenceShown(meeting, Date.now())
  const tile = meetingTile(shown, lang, readerZone)
  const { when, zone: offset } = meetingCardWhen(shown, lang, readerZone)
  const zone = zoneLine(offset, zoneCity(readerZone), t)
  const video = labelled(
    meeting.videoConferenceUrl,
    app.meetUrl,
    t('meeting.join')
  )
  const calendar = labelled(
    meeting.url,
    twakeCalendarUrl,
    t('meeting.seeInCalendar')
  )
  // Calendar opens an event by its uid; any member writes the key: a name
  // proves nobody, only the reader's own Matrix id does
  const isInvited =
    !isOwn &&
    meeting.uid !== '' &&
    app.meetingScheduler !== null &&
    meeting.attendees.some(attendee => attendee.userId === userId)
  const answer = useMeetingAnswer(
    roomId,
    meeting,
    calendar?.isService ? calendar.href : null
  )
  const avatars = useAttendeeAvatars(roomId, accountKey, meeting)
  return (
    <>
      <MeetingCard
        title={meeting.title}
        month={tile.month}
        day={tile.day}
        whenLabel={t('meeting.when')}
        when={when}
        zone={zone}
        video={
          video && {
            ...video,
            copyLabel: t('chat.copyLink'),
            onCopy: () => {
              void copyLink(video.href, {
                copied: t('chat.linkCopied'),
                refused: t('chat.copyRefused')
              })
            }
          }
        }
        calendar={calendar}
        onJoinClick={href => openCallInTwakeSpace(href, app.meetUrl)}
        attendees={{
          avatars,
          label: t('meeting.participants', { smart_count: avatars.length })
        }}
        {...(isInvited
          ? {
              answers: {
                label: t('meeting.answerLabel'),
                yesLabel: t('meeting.yes'),
                noLabel: t('meeting.no'),
                onAnswer: answer.answer
              }
            }
          : {})}
      />
      {answer.dialog}
    </>
  )
}

/**
 * The meeting with the dates of its occurrence on or next at `now`; a
 * one-off meeting, or a series once over, with its own (its master's).
 * Used by: MeetingMessage, RoomMeetingRow.
 */
export function occurrenceShown<M extends AnnouncedMeeting>(
  meeting: M,
  now: number
): M {
  return { ...meeting, ...occurrenceAt(meeting, now) }
}

/** Size of an attendee's avatar on the card. */
const FACE = 24

/**
 * An avatar for each attendee of the meeting: one with a Matrix id drawn as
 * the room knows that member, picture and name, else by the name of the
 * key; one with neither, a generic one. The members are read only for a
 * meeting that names someone by an id.
 */
function useAttendeeAvatars(
  roomId: string,
  accountKey: string,
  meeting: AnnouncedMeeting
): ReactNode[] {
  const { app } = useChatApp()
  const { data: members = [] } = useQuery({
    ...membersQuery(app, accountKey, roomId),
    enabled: meeting.attendees.some(attendee => attendee.userId !== null)
  })
  const byId = new Map<string, RoomMemberDetail>(
    members.map(member => [member.userId, member])
  )
  return meeting.attendees.map((attendee, index) => {
    const member = attendee.userId ? byId.get(attendee.userId) : undefined
    const name = member?.name ?? attendee.name ?? attendee.userId
    // The list never changes: its place is its key
    const key = `${String(index)}${attendee.userId ?? ''}`
    return name ? (
      <PersonAvatar
        key={key}
        name={name}
        mxcUrl={member?.avatarUrl ?? null}
        size={FACE}
      />
    ) : (
      <Avatar key={key} size={FACE} alt="" />
    )
  })
}

/**
 * A link and its label: `label` when it is on the origin of `service`,
 * otherwise its host, so that a look-alike address (another host, a user
 * part, `http:`) never borrows the name of a service; `isService` says
 * which, for the card to draw only a vouched link as the join. Null without
 * a link. Used by: MeetingMessage, RoomMeetingRow (its « Join »).
 */
export function labelled(
  href: string | null,
  service: string | null | undefined,
  label: string
): { href: string; label: string; isService: boolean } | null {
  if (href === null) return null
  // A web link: the domain read it so (readMeetingContent)
  const link = new URL(href)
  const isService = link.origin === parsed(service)?.origin
  return { href, label: isService ? label : link.host, isService }
}

/** The URL of a service, or null: a broken config never throws in render. */
function parsed(url: string | null | undefined): URL | null {
  if (!url) return null
  try {
    return new URL(url)
  } catch {
    return null
  }
}

/** Copies the link and says so; a refusal (no https, no permission) too. */
async function copyLink(
  href: string,
  notices: { copied: string; refused: string }
): Promise<void> {
  try {
    await navigator.clipboard.writeText(href)
    notifyMessage(notices.copied)
  } catch {
    notifyMessageFailed(notices.refused)
  }
}

/** « Heure de Paris (UTC+1) »; the offset alone without a city or a zone. */
function zoneLine(
  offset: string | null,
  city: string | null,
  t: ReturnType<typeof useI18n>['t']
): string | null {
  return offset && city ? t('meeting.zone', { city, offset }) : offset
}
