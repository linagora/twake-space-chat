import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { CalendarToday, Icon, Plus } from '@linagora/twake-icons'
import { Button, Menu } from '@linagora/twake-mui'

import { type AnnouncedMeeting } from '@/domain/meeting'
import { MenuAction } from '@/ds/MenuAction/MenuAction'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { showActionFailed, showToast } from './toasts'
import { useI18n } from './useI18n'
import { usePickMeeting } from './usePickMeeting'
import { useScheduleMeeting } from './useScheduleMeeting'

export function useAssociateMeeting(
  roomId: string,
  canChange: boolean
): {
  button: ReactElement | null
  openAt: ((anchor: HTMLElement) => void) | null
  dialogs: ReactElement
} {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const associate =
    (source: 'new' | 'picked') =>
    (text: string, meeting: AnnouncedMeeting): void => {
      void app.meetings
        .associateNewMeeting(roomId, text, meeting, 'pointer', source)
        .then(result => {
          if (!result.ok && result.error === 'already_associated') {
            showToast({
              message: t('meeting.alreadyAssociated'),
              testId: 'meeting-already-associated'
            })
          } else if (!result.ok) showActionFailed(t, result.error)
          return queryClient.invalidateQueries({
            queryKey: chatKeys.roomMeetings(accountKey, roomId)
          })
        })
    }
  const created = useScheduleMeeting(roomId, associate('new'))
  const picked = usePickMeeting(associate('picked'))
  const close = (): void => {
    setAnchor(null)
  }
  const { onPick } = picked
  const newMeeting = created.action
  const isOffered = canChange && onPick && newMeeting
  const dialogs = (
    <>
      {created.dialog}
      {picked.dialog}
      {isOffered ? (
        <Menu anchorEl={anchor} open={anchor !== null} onClose={close}>
          <MenuAction
            icon={<Icon icon={CalendarToday} />}
            label={t('meeting.pick')}
            data-testid="room-meetings-pick"
            onClick={() => {
              close()
              onPick()
            }}
          />
          <MenuAction
            icon={<Icon icon={Plus} />}
            label={t('meeting.newMeeting')}
            data-testid="room-meetings-new"
            onClick={event => {
              close()
              newMeeting.onClick(event.nativeEvent)
            }}
          />
        </Menu>
      ) : null}
    </>
  )
  if (!isOffered) return { button: null, openAt: null, dialogs }
  return {
    dialogs,
    openAt: setAnchor,
    button: (
      <Button
        size="small"
        startIcon={<Icon icon={Plus} />}
        data-testid="room-meetings-associate"
        aria-haspopup="menu"
        onClick={event => {
          event.currentTarget.focus()
          setAnchor(event.currentTarget)
        }}
      >
        {t('meeting.associate')}
      </Button>
    )
  }
}
