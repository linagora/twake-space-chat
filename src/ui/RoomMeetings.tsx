import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Icon, Plus, Previous } from '@linagora/twake-icons'
import { Button, List } from '@linagora/twake-mui'

import { type AnnouncedMeeting } from '@/domain/meeting'
import { upcomingMeetings } from '@/domain/roomMeetings'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelSurface, PanelTitle } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'

import { RoomMeetingRow } from './RoomMeetingRow'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { chatKeys, roomMeetingsQuery } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'
import { useScheduleMeeting } from './useScheduleMeeting'

/** The meetings the section shows; « See all » shows the rest. */
const SHOWN = 3

/**
 * The section « Meetings » of the info pane of a room (lot 3 of Meetings in
 * Chat): its next three meetings not yet ended, the soonest first, « See
 * all » when it has more, and « Associate a meeting » for who may change
 * them. None when there is nothing to show nor to do.
 *
 * How it works: reads the meetings with TanStack Query (`roomMeetingsQuery`,
 * read again with the room's state); « Associate a meeting » is the flow of
 * « Schedule a meeting » (`useScheduleMeeting`: the form of Twake Calendar in
 * a dialog of Chat), whose event goes to the room as its card and is
 * associated. Only where the form can show in Chat (`meetingScheduler`).
 *
 * Used by: InfoPanel.
 */
export function RoomMeetings({
  roomId,
  onSeeAll
}: {
  roomId: string
  onSeeAll: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(roomMeetingsQuery(app, accountKey, roomId))
  const canChange = data?.canChange === true
  const associate = useAssociateNewMeeting(roomId, canChange)
  const { onAssociate } = associate
  const meetings = data?.meetings ?? []
  if (meetings.length === 0 && !onAssociate) return null
  const now = Date.now()
  const shown = upcomingMeetings(meetings, now).slice(0, SHOWN)
  return (
    <PanelSurface isEdgeToEdge data-testid="room-meetings">
      <PanelTitle>{t('meeting.section')}</PanelTitle>
      <List dense disablePadding>
        {shown.map(entry => (
          <RoomMeetingRow
            key={entry.id}
            roomId={roomId}
            entry={entry}
            canChange={canChange}
            now={now}
          />
        ))}
      </List>
      <SectionButtons
        onSeeAll={
          meetings.length > shown.length
            ? event => {
                app.tracking.trackUiAction({
                  name: 'room_meetings_opened',
                  roomId,
                  input: inputOf(event)
                })
                onSeeAll()
              }
            : undefined
        }
        onAssociate={onAssociate}
      />
      {associate.dialog}
    </PanelSurface>
  )
}

/** « See all » and « Associate a meeting » under the rows; an absent one is hidden. */
function SectionButtons({
  onSeeAll,
  onAssociate
}: {
  onSeeAll: ((event: MouseEvent) => void) | undefined
  onAssociate: ((event: MouseEvent) => void) | undefined
}): ReactElement {
  const { t } = useI18n()
  return (
    <Stack direction="row" gap={1} paddingX={1} paddingY={0.5}>
      {onSeeAll ? (
        <Button
          size="small"
          data-testid="room-meetings-see-all"
          onClick={event => {
            onSeeAll(event.nativeEvent)
          }}
        >
          {t('meeting.seeAll')}
        </Button>
      ) : null}
      {onAssociate ? (
        <Button
          size="small"
          startIcon={<Icon icon={Plus} />}
          data-testid="room-meetings-associate"
          onClick={event => {
            onAssociate(event.nativeEvent)
          }}
        >
          {t('meeting.associate')}
        </Button>
      ) : null}
    </Stack>
  )
}

/**
 * « Associate a meeting »: the form of Calendar, as « Schedule a meeting »,
 * whose event goes to the room as its card and is associated with it.
 */
function useAssociateNewMeeting(
  roomId: string,
  canChange: boolean
): {
  /** Absent for who may not change the meetings, or without the form in Chat. */
  onAssociate: ((event: MouseEvent) => void) | undefined
  dialog: ReactElement | null
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { action, dialog } = useScheduleMeeting(
    roomId,
    (text: string, meeting: AnnouncedMeeting) => {
      void app.meetings
        .associateNewMeeting(roomId, text, meeting, 'pointer')
        .then(result => {
          if (!result.ok) showActionFailed(t, result.error)
          return queryClient.invalidateQueries({
            queryKey: chatKeys.roomMeetings(accountKey, roomId)
          })
        })
    }
  )
  // Only where the form shows in Chat: a tab of Calendar associates nothing
  const isOffered = canChange && app.meetingScheduler !== null
  return { onAssociate: isOffered ? action?.onClick : undefined, dialog }
}

/**
 * « See all »: every meeting of the room in the side pane, the upcoming ones
 * soonest first, then those already ended, as Media is a view of the pane;
 * « Back » goes back to the info. Used by: InfoPanel.
 */
export function RoomMeetingsView({
  roomId,
  onBack
}: {
  roomId: string
  onBack: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(roomMeetingsQuery(app, accountKey, roomId))
  const meetings = data?.meetings ?? []
  const now = Date.now()
  const upcoming = upcomingMeetings(meetings, now)
  const ended = meetings.filter(entry => !upcoming.includes(entry))
  return (
    <DetailPage
      data-testid="info-panel"
      isInScroller
      header={
        <PaneHeader
          level={1}
          focusKey={roomId}
          title={t('meeting.allTitle')}
          navigation={
            <IconAction
              label={t('common.back')}
              data-testid="room-meetings-back"
              onClick={onBack}
            >
              <Icon icon={Previous} />
            </IconAction>
          }
        />
      }
    >
      <List data-testid="room-meetings-view">
        {[...upcoming, ...ended].map(entry => (
          <RoomMeetingRow
            key={entry.id}
            roomId={roomId}
            entry={entry}
            canChange={data?.canChange === true}
            now={now}
          />
        ))}
      </List>
    </DetailPage>
  )
}
