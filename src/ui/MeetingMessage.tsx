import { type ReactElement } from 'react'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type AnnouncedMeeting, meetingWhen } from '@/domain/meeting'
import { MeetingCard } from '@/ds/MeetingCard/MeetingCard'

import { notifyMessage, notifyMessageFailed } from './MessageDialogs'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * The meeting of Twake Calendar a message announces (D769), as its card, in
 * place of its text and of the preview of its links.
 *
 * How it works: reads the language of the reader and the zone of the
 * browser (`Intl`) at render, so the tile and « When » are the reader's; an
 * all-day meeting is read in UTC, as `meetingWhen` does. A link gets the
 * label that vouches for it (« Join », « See in your
 * Calendar ») only on the origin of Meet or of Calendar of the deployment:
 * any member can send the meeting, any other link shows its host, and a
 * video link not of Meet is a plain link, never the orange join. The join
 * goes through `openCallInTwakeSpace`, as a link to Meet in a text does.
 *
 * Used by: MessageItem.
 */
export function MeetingMessage({
  meeting
}: {
  meeting: AnnouncedMeeting
}): ReactElement {
  const { t, lang } = useI18n()
  const { app, twakeCalendarUrl } = useChatApp()
  const readerZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  // The day on the tile: the one « When » starts on
  const tileZone = meeting.allDay ? 'UTC' : readerZone
  const start = new Date(meeting.start)
  const part = (options: Intl.DateTimeFormatOptions): string =>
    new Intl.DateTimeFormat(lang, { ...options, timeZone: tileZone }).format(
      start
    )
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
  return (
    <MeetingCard
      title={meeting.title}
      month={part({ month: 'short' })}
      day={part({ day: 'numeric' })}
      whenLabel={t('meeting.when')}
      when={meetingWhen(meeting, lang, readerZone)}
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
    />
  )
}

/**
 * A link and its label: `label` when it is on the origin of `service`,
 * otherwise its host, so that a look-alike address (another host, a user
 * part, `http:`) never borrows the name of a service; `isService` says
 * which, for the card to draw only a vouched link as the join. Null without
 * a link.
 */
function labelled(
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
