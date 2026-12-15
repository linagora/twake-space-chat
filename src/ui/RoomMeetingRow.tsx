import { useQueryClient } from '@tanstack/react-query'
import { useState, type MouseEvent, type ReactElement } from 'react'

import { CalendarToday, Dots, Icon, Share, Trash } from '@linagora/twake-icons'
import {
  ListItem,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem
} from '@linagora/twake-mui'

import { openCallInTwakeSpace } from '@/app/twakeSpace'
import { type InputMethod } from '@/application/analytics/events'
import { meetingCardWhen } from '@/domain/meeting'
import { type Result } from '@/domain/result'
import { isMeetingOn, type RoomMeeting } from '@/domain/roomMeetings'
import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { JoinLink } from '@/ds/MeetingCard/MeetingCardParts'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { Stack } from '@/ds/Stack/Stack'

import { labelled, occurrenceShown } from './MeetingMessage'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

/**
 * One meeting associated with a room: an event icon (D769), its
 * title and when it is, in the zone of the reader (a series: its occurrence
 * on or next, `occurrenceShown`), and its « … »: « See in
 * your Calendar » (a link of Calendar only), « Share in the room » and
 * « Remove » for who may change the meetings. A meeting whose card cannot
 * be read says « Details unavailable », still removable. While it is on
 * (at `now`, read once by the list for all its rows), a video conference
 * of the Meet of the deployment gets « Join », the join of its card
 * (`JoinLink`, vouched by `labelled`, kept by Twake Space in its call
 * window through `openCallInTwakeSpace`).
 *
 * How it works: the menu is local state of the row (`useState`); a share
 * or a removal goes through the use cases of `app.meetings`, says a failure
 * in a toast, and reads the meetings of the room again (TanStack Query), as
 * the sync would.
 *
 * Used by: RoomMeetings, RoomMeetingsView.
 */
export function RoomMeetingRow({
  roomId,
  entry,
  canChange,
  now
}: {
  roomId: string
  entry: RoomMeeting
  canChange: boolean
  /** The time the list is drawn at, in ms. */
  now: number
}): ReactElement {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { meeting } = entry
  const title = meeting?.title ?? t('meeting.detailsUnavailable')
  const readerZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  // A series shows its occurrence on or next, not its master
  const shown = meeting && occurrenceShown(meeting, now)
  return (
    <ListItem
      data-testid="room-meeting"
      secondaryAction={
        <IconAction
          size="small"
          data-testid="room-meeting-actions"
          label={t('meeting.actionsOf', { title })}
          aria-haspopup="menu"
          onClick={event => {
            setAnchor(event.currentTarget)
          }}
        >
          <Icon icon={Dots} size={16} />
        </IconAction>
      }
    >
      <Stack direction="row" gap={1.5} align="center" grow>
        <ListItemIcon data-testid="room-meeting-icon">
          <Icon icon={CalendarToday} />
        </ListItemIcon>
        <ListItemText
          primary={title}
          secondary={
            shown ? meetingCardWhen(shown, lang, readerZone).when : null
          }
          // The title keeps its line; the hours wrap, to read whole in 360 px.
          // A secondary slot replaces the ellipsis of twake-mui, so its
          // caption variant is given again.
          slotProps={{
            primary: { noWrap: true },
            secondary: { variant: 'caption' }
          }}
        />
        {meeting && isMeetingOn(meeting, now) ? (
          <Join href={meeting.videoConferenceUrl} meetUrl={app.meetUrl} />
        ) : null}
      </Stack>
      <MeetingMenu
        roomId={roomId}
        entry={entry}
        canChange={canChange}
        anchor={anchor}
        onClose={() => {
          setAnchor(null)
        }}
      />
    </ListItem>
  )
}

/** « Join » of a meeting that is on, when its link is of Meet; else none. */
function Join({
  href,
  meetUrl
}: {
  href: string | null
  meetUrl: string | null
}): ReactElement | null {
  const { t } = useI18n()
  const video = labelled(href, meetUrl, t('meeting.join'))
  if (!video?.isService) return null
  return (
    <JoinLink
      href={video.href}
      onJoinClick={link => openCallInTwakeSpace(link, meetUrl)}
      data-testid="room-meeting-join"
    >
      {video.label}
    </JoinLink>
  )
}

/** The « … » of a meeting: what the user may do with it. */
function MeetingMenu({
  roomId,
  entry,
  canChange,
  anchor,
  onClose
}: {
  roomId: string
  entry: RoomMeeting
  canChange: boolean
  anchor: HTMLElement | null
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, twakeCalendarUrl } = useChatApp()
  const queryClient = useQueryClient()
  const isDense = useDense()
  const { meeting } = entry
  const calendarLink = calendarLinkOf(meeting?.url, twakeCalendarUrl)
  const run =
    (
      write: (
        roomId: string,
        id: string,
        input: InputMethod
      ) => Promise<Result<string>>
    ): ((event: MouseEvent) => void) =>
    event => {
      onClose()
      void write(roomId, entry.id, inputOf(event.nativeEvent)).then(result => {
        if (!result.ok) showActionFailed(t, result.error)
        return queryClient.invalidateQueries({
          queryKey: chatKeys.roomMeetings(accountKey, roomId)
        })
      })
    }
  return (
    <Menu anchorEl={anchor} open={anchor !== null} onClose={onClose}>
      {calendarLink ? (
        // A link, which MenuAction does not draw: its density by hand
        <MenuItem
          component="a"
          dense={isDense}
          data-testid="room-meeting-calendar"
          href={calendarLink}
          target="_blank"
          rel="noopener noreferrer"
          onClick={onClose}
        >
          <ListItemIcon>
            <Icon icon={CalendarToday} />
          </ListItemIcon>
          <ListItemText primary={t('meeting.seeInCalendar')} />
        </MenuItem>
      ) : null}
      {/* In an encrypted room a share moves the pointer: a state write */}
      {canChange && meeting ? (
        <MenuAction
          icon={<Icon icon={Share} />}
          label={t('meeting.share')}
          data-testid="room-meeting-share"
          onClick={run(app.meetings.shareMeeting)}
        />
      ) : null}
      {canChange ? (
        <MenuAction
          icon={<Icon icon={Trash} />}
          label={t('meeting.remove')}
          isDestructive
          data-testid="room-meeting-remove"
          onClick={run(app.meetings.removeMeeting)}
        />
      ) : null}
    </Menu>
  )
}

/**
 * The link of the meeting only when it is a page of the Calendar of the
 * deployment: « See in your Calendar » vouches for it (as the card does).
 */
function calendarLinkOf(
  url: string | null | undefined,
  calendarUrl: string | null | undefined
): string | null {
  if (!url || !calendarUrl) return null
  // A web link: the domain read it so (readMeetingContent); a broken config
  // never throws in render
  return URL.parse(url)?.origin === URL.parse(calendarUrl)?.origin ? url : null
}
