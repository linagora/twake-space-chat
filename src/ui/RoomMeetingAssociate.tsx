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

/**
 * « Associate a meeting » in the info pane of a room: a button that opens a
 * menu, « Pick from my calendar » (an event already in Twake Calendar, a
 * series too, `usePickMeeting`) and « New meeting » (the form of Calendar,
 * `useScheduleMeeting`). Either way the event goes to the room as its card
 * and is associated with it (`associateNewMeeting`), then the meetings of
 * the room are read again. The button is absent for who may not change the
 * meetings, or without the scheduler in Chat (a tab of Calendar associates
 * nothing).
 *
 * How it works: the menu is local state; the button is focused before the
 * menu opens, so that the menu and then the dialogs give the focus back to
 * it when they end (Safari does not focus a clicked button).
 *
 * Used by: RoomMeetings.
 *
 * The composer opens the same menu from its « / » (`openAt`, under the field),
 * the menu being drawn with the `dialogs`.
 *
 * @returns `button` and `openAt` (null when not offered) and the `dialogs`
 * to draw
 */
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
            // Not an error: the room has it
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
  // Without Calendar (no TWAKE_CALENDAR_URL) none is offered, as before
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
          // Safari does not focus a clicked button: focus it first so that
          // the menu (and the dialogs after it) restore it when they end
          event.currentTarget.focus()
          setAnchor(event.currentTarget)
        }}
      >
        {t('meeting.associate')}
      </Button>
    )
  }
}
