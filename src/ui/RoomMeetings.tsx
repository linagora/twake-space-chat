import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Icon, Previous } from '@linagora/twake-icons'
import { Button, List } from '@linagora/twake-mui'

import { allMeetings, upcomingMeetings } from '@/domain/roomMeetings'
import { DetailPage } from '@/ds/DetailPage/DetailPage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelSurface, PanelTitle } from '@/ds/PanelCard/PanelCard'
import { Stack } from '@/ds/Stack/Stack'

import { useAssociateMeeting } from './RoomMeetingAssociate'
import { RoomMeetingRow } from './RoomMeetingRow'
import { inputOf } from './analyticsCapture'
import { useChatApp } from './chatAppContext'
import { roomMeetingsQuery } from './queries'
import { useI18n } from './useI18n'

const SHOWN = 3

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
  const associate = useAssociateMeeting(roomId, canChange)
  const meetings = data?.meetings ?? []
  if (meetings.length === 0 && !associate.button) return null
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
        associate={associate.button}
      />
      {associate.dialogs}
    </PanelSurface>
  )
}

function SectionButtons({
  onSeeAll,
  associate
}: {
  onSeeAll: ((event: MouseEvent) => void) | undefined
  associate: ReactElement | null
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
      {associate}
    </Stack>
  )
}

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
  const now = Date.now()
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
        {allMeetings(data?.meetings ?? [], now).map(entry => (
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
