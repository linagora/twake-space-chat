import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, type ReactElement } from 'react'

import { Dialog, DialogContent } from '@linagora/twake-mui'

import { type RoomNotificationPrefs } from '@/domain/roomNotificationPrefs'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { roomNotificationPrefsQuery } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

const OFF: RoomNotificationPrefs = {
  followAllThreads: false,
  badgeEveryMessage: false
}

/**
 * « Advanced settings » of a room (after Slack): « Follow every thread » and
 * « Badge every new message », saved for this room alone. Its notification
 * level is not touched.
 *
 * How it works: the switches show the settings read through TanStack Query
 * (`roomNotificationPrefsQuery`), which `LiveUpdates` refetches when the
 * account data changes, so a change made in another tab shows here. A click
 * saves both switches through `app.rooms.setRoomNotificationPrefs`; while it
 * runs the switches show the value being saved, so a second click builds on
 * the first. A failed save says so in a toast and the switch falls back to
 * what is saved. The title takes the focus as the dialog opens.
 *
 * Used by: InfoPanel (the « … » menu of the room info).
 */
export function RoomNotificationPrefsDialog({
  roomId,
  onClose
}: {
  roomId: string
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const query = roomNotificationPrefsQuery(app, accountKey, roomId)
  const { data: saved = OFF } = useQuery(query)
  const save = useMutation({
    mutationFn: async (prefs: RoomNotificationPrefs) => {
      const result = await app.rooms.setRoomNotificationPrefs(
        roomId,
        prefs,
        'pointer'
      )
      if (!result.ok) throw new Error(result.error)
      return prefs
    },
    // The sync brings it back later; shown at once
    onSuccess: prefs => {
      queryClient.setQueryData(query.queryKey, prefs)
    },
    onError: error => {
      showActionFailed(t, error.message, 'room-notification-prefs-notice')
    }
  })
  const shown = save.isPending ? save.variables : saved
  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      data-testid="room-notification-prefs-dialog"
      onClose={onClose}
    >
      <ClosableDialogTitle id={titleId} focusesTitle onClose={onClose}>
        {t('info.advancedSettings')}
      </ClosableDialogTitle>
      <DialogContent>
        <Stack gap={2}>
          <ToggleRow
            label={t('info.followAllThreads')}
            help={t('info.followAllThreadsHelp')}
            checked={shown.followAllThreads}
            data-testid="room-follow-all-threads"
            onChange={followAllThreads => {
              save.mutate({ ...shown, followAllThreads })
            }}
          />
          <ToggleRow
            label={t('info.badgeEveryMessage')}
            help={t('info.badgeEveryMessageHelp')}
            checked={shown.badgeEveryMessage}
            data-testid="room-badge-every-message"
            onChange={badgeEveryMessage => {
              save.mutate({ ...shown, badgeEveryMessage })
            }}
          />
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
