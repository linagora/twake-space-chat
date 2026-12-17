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

export function MeetingMessage({
  roomId,
  meeting,
  isOwn
}: {
  roomId: string
  meeting: AnnouncedMeeting
  isOwn: boolean
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey, userId, twakeCalendarUrl } = useChatApp()
  const readerZone = Intl.DateTimeFormat().resolvedOptions().timeZone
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

export function occurrenceShown<M extends AnnouncedMeeting>(
  meeting: M,
  now: number
): M {
  return { ...meeting, ...occurrenceAt(meeting, now) }
}

const FACE = 24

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

export function labelled(
  href: string | null,
  service: string | null | undefined,
  label: string
): { href: string; label: string; isService: boolean } | null {
  if (href === null) return null
  const link = new URL(href)
  const isService = link.origin === parsed(service)?.origin
  return { href, label: isService ? label : link.host, isService }
}

function parsed(url: string | null | undefined): URL | null {
  if (!url) return null
  try {
    return new URL(url)
  } catch {
    return null
  }
}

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

function zoneLine(
  offset: string | null,
  city: string | null,
  t: ReturnType<typeof useI18n>['t']
): string | null {
  return offset && city ? t('meeting.zone', { city, offset }) : offset
}
