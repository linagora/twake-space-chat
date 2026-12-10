import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, type ReactElement } from 'react'

import {
  Dialog,
  DialogContent,
  FormControlLabel,
  MenuItem,
  Radio,
  RadioGroup,
  TextField
} from '@linagora/twake-mui'

import { type NotificationLevel } from '@/domain/notifications'
import { type RoomNotificationPrefs } from '@/domain/roomNotificationPrefs'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { useChatApp } from './chatAppContext'
import { roomNotificationPrefsQuery } from './queries'
import { showActionFailed } from './toasts'
import { useI18n } from './useI18n'

/** A room never set: Desktop and Mobile on, the two others off. */
const NEVER_SET: RoomNotificationPrefs = {
  desktop: true,
  mobile: true,
  followAllThreads: false,
  badgeEveryMessage: false,
  suppressRoomMention: false
}

const LEVELS = [
  { level: 'all', label: 'info.levelAll' },
  { level: 'mentions', label: 'info.levelMentions' },
  { level: 'none', label: 'info.levelNone' }
] as const satisfies readonly { level: NotificationLevel; label: string }[]

/** The lengths of a mute, in minutes, with their words. */
const LENGTHS = [
  { minutes: 15, label: 'info.mute15m' },
  { minutes: 60, label: 'info.mute1h' },
  { minutes: 180, label: 'info.mute3h' },
  { minutes: 480, label: 'info.mute8h' },
  { minutes: 1440, label: 'info.mute24h' }
] as const

/** The value of the choice « Until I turn it back on » and of a running end. */
const NO_END = 'none'
const RUNNING = 'running'

/** The switches, in their order on screen, with their words and test ids. */
const SWITCHES = [
  {
    key: 'suppressRoomMention',
    label: 'info.suppressRoomMention',
    help: 'info.suppressRoomMentionHelp',
    testId: 'room-suppress-room-mention'
  },
  {
    key: 'desktop',
    label: 'info.desktopNotifications',
    help: 'info.desktopNotificationsHelp',
    testId: 'room-desktop-notifications'
  },
  {
    key: 'mobile',
    label: 'info.mobileNotifications',
    help: 'info.mobileNotificationsHelp',
    testId: 'room-mobile-notifications'
  },
  {
    key: 'followAllThreads',
    label: 'info.followAllThreads',
    help: 'info.followAllThreadsHelp',
    testId: 'room-follow-all-threads'
  },
  {
    key: 'badgeEveryMessage',
    label: 'info.badgeEveryMessage',
    help: 'info.badgeEveryMessageHelp',
    testId: 'room-badge-every-message'
  }
] as const satisfies readonly {
  key: keyof RoomNotificationPrefs
  label: string
  help: string
  testId: string
}[]

/**
 * « Advanced settings » of a room (after Slack): « Desktop notifications »
 * (the tabs of the app), « Mobile notifications » (the push of the server),
 * « Follow every thread » and « Badge every new message », saved for this
 * room alone. Its notification level is not touched.
 *
 * How it works: the switches show the settings read through TanStack Query
 * (`roomNotificationPrefsQuery`), which `LiveUpdates` refetches when the
 * account data changes (push rules included), so a change made in another
 * tab or on another device shows here. A click saves through
 * `app.rooms.setRoomNotificationPrefs`, which writes only the switch that
 * changed; while it runs the switches show the value being saved, so a
 * second click builds on the first. A failed save says so in a toast and the
 * switch falls back to what is saved. The title takes the focus as the
 * dialog opens.
 *
 * Used by: InfoPanel (the « … » menu of the room info).
 */
export function RoomNotificationPrefsDialog({
  roomId,
  level,
  onChooseLevel,
  onClose
}: {
  roomId: string
  /** The level of the room as the info panel shows it. */
  level: NotificationLevel | undefined
  onChooseLevel: (level: NotificationLevel) => void
  onClose: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const titleId = useId()
  const query = roomNotificationPrefsQuery(app, accountKey, roomId)
  const { data: saved = NEVER_SET } = useQuery(query)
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
  const endsAt =
    shown.muteUntil !== undefined && shown.muteUntil > Date.now()
      ? shown.muteUntil
      : undefined
  /** A new end (or none): the other settings stay as they are. */
  const chooseLength = (value: string): void => {
    const { muteUntil: _former, ...rest } = shown
    const minutes = Number(value)
    save.mutate(
      value === NO_END
        ? rest
        : { ...rest, muteUntil: Date.now() + minutes * 60_000 }
    )
  }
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
        {/* twake-mui gives a content no bottom padding (DialogActions would):
            without its own, the last row sat on the edge */}
        <Stack gap={2} paddingY={1} paddingBottom={3}>
          <RadioGroup
            aria-label={t('info.notificationLevel')}
            value={level ?? 'all'}
            onChange={(_event, next) => {
              onChooseLevel(next as NotificationLevel)
            }}
          >
            {LEVELS.map(choice => (
              <FormControlLabel
                key={choice.level}
                value={choice.level}
                control={
                  <Radio
                    slotProps={{
                      input: {
                        'data-testid': `room-level-${choice.level}`
                      } as object
                    }}
                  />
                }
                label={t(choice.label)}
              />
            ))}
          </RadioGroup>
          {level !== undefined && level !== 'all' ? (
            <TextField
              select
              size="small"
              value={endsAt === undefined ? NO_END : RUNNING}
              slotProps={{
                htmlInput: { 'data-testid': 'room-mute-length' },
                select: {
                  SelectDisplayProps: {
                    'aria-label': t('info.muteDuration'),
                    'data-testid': 'room-mute-length-select'
                  } as object
                }
              }}
              onChange={event => {
                // The running end is only shown: picking it changes nothing
                if (event.target.value !== RUNNING) {
                  chooseLength(event.target.value)
                }
              }}
            >
              {LENGTHS.map(({ minutes, label }) => (
                <MenuItem
                  key={minutes}
                  value={String(minutes)}
                  data-testid="room-mute-length-option"
                >
                  {t(label)}
                </MenuItem>
              ))}
              <MenuItem value={NO_END} data-testid="room-mute-length-option">
                {t('info.muteUntilBackOn')}
              </MenuItem>
              {endsAt === undefined ? null : (
                <MenuItem value={RUNNING} data-testid="room-mute-length-option">
                  {t('info.muteUntilTime', {
                    time: new Date(endsAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit'
                    })
                  })}
                </MenuItem>
              )}
            </TextField>
          ) : null}
          {SWITCHES.map(({ key, label, help, testId }) => (
            <ToggleRow
              key={key}
              label={t(label)}
              help={t(help)}
              checked={shown[key]}
              data-testid={testId}
              onChange={checked => {
                save.mutate({ ...shown, [key]: checked })
              }}
            />
          ))}
        </Stack>
      </DialogContent>
    </Dialog>
  )
}
