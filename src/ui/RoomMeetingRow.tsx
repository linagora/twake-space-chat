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
import { meetingCardWhen, meetingTile } from '@/domain/meeting'
import { type Result } from '@/domain/result'
import { isMeetingOn, type RoomMeeting } from '@/domain/roomMeetings'
import { useDense } from '@/ds/Density/Density'
import { IconAction } from '@/ds/IconAction/IconAction'
import { DateTile, JoinLink } from '@/ds/MeetingCard/MeetingCardParts'
import { MenuAction } from '@/ds/MenuAction/MenuAction'
import { Stack } from '@/ds/Stack/Stack'

import { labelled, occurrenceShown } from './MeetingMessage'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

export function RoomMeetingRow({
  roomId,
  entry,
  canChange,
  now
}: {
  roomId: string
  entry: RoomMeeting
  canChange: boolean
  now: number
}): ReactElement {
  const { t, lang } = useI18n()
  const { app } = useChatApp()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const { meeting } = entry
  const title = meeting?.title ?? t('meeting.detailsUnavailable')
  const readerZone = Intl.DateTimeFormat().resolvedOptions().timeZone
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
        {shown ? <DateTile {...meetingTile(shown, lang, readerZone)} /> : null}
        <ListItemText
          primary={title}
          secondary={
            shown ? meetingCardWhen(shown, lang, readerZone).when : null
          }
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

function calendarLinkOf(
  url: string | null | undefined,
  calendarUrl: string | null | undefined
): string | null {
  if (!url || !calendarUrl) return null
  return URL.parse(url)?.origin === URL.parse(calendarUrl)?.origin ? url : null
}
