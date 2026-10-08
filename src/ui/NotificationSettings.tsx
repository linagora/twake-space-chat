import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  FormControl,
  FormControlLabel,
  FormLabel,
  Radio,
  RadioGroup,
  Switch,
  Typography
} from '@linagora/twake-mui'

import {
  type NotificationPreferences,
  type NotificationSettings as Levels
} from '@/domain/notifications'
import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  useDisplayPreferences
} from './displayPreferences'
import { useI18n } from './useI18n'

type Kind = 'directMessages' | 'groups'
type Switches = 'mentionsOfMe' | 'invitations' | 'memberEvents' | 'notices'
const SWITCHES: Switches[] = [
  'mentionsOfMe',
  'invitations',
  'memberEvents',
  'notices'
]

/** The defaults of the account: what direct and group rooms tell. */
export function NotificationSettings(): ReactElement {
  const { t, lang } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const labelId = useId()
  const queryKey = ['notificationSettings', accountKey]
  const { data: settings } = useQuery({
    queryKey,
    queryFn: () => app.notifications.fetchNotificationSettings()
  })
  const save = useMutation({
    mutationFn: (next: Levels) =>
      app.notifications.saveNotificationSettings(next, 'pointer'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey })
  })

  const { doNotDisturb } = useDisplayPreferences()
  const [device, setDevice] = useState(() =>
    app.notifications.fetchNotificationDevice()
  )
  const webPushKey = ['webPush', accountKey]
  const saveDevice = useMutation({
    mutationFn: async (preferences: NotificationPreferences) => {
      const saved = await app.notifications.saveNotificationDevice(
        preferences,
        'pointer'
      )
      const isOn = await app.notifications.syncWebPush?.({
        lang,
        body: t('notifications.pushBody'),
        inRoom: t('notifications.pushInRoom'),
        encryptedBody: t('notifications.pushEncryptedBody'),
        callBody: t('call.isCalling')
      })
      queryClient.setQueryData(webPushKey, isOn ?? false)
      return saved
    },
    onSuccess: setDevice
  })
  // Whether a closed tab notifies: what the sync of this device says
  // eslint-disable-next-line @tanstack/query/exhaustive-deps -- The language only words the notification: no refetch when it changes
  const { data: isPushOn } = useQuery({
    queryKey: webPushKey,
    queryFn: async () =>
      (await app.notifications.syncWebPush?.({
        lang,
        body: t('notifications.pushBody'),
        inRoom: t('notifications.pushInRoom'),
        encryptedBody: t('notifications.pushEncryptedBody'),
        callBody: t('call.isCalling')
      })) ?? false,
    enabled: app.notifications.syncWebPush !== null
  })

  // On by default (D71), but nothing shows before the browser allows it
  const isBrowserOn =
    device.preferences.browser && device.permission === 'granted'

  const choice = (kind: Kind): ReactElement => (
    <FormControl disabled={!settings || save.isPending}>
      <FormLabel id={`${labelId}-${kind}`}>
        {t(`notifications.${kind}`)}
      </FormLabel>
      <RadioGroup
        aria-labelledby={`${labelId}-${kind}`}
        value={settings?.[kind] ?? 'all'}
        onChange={(_event, value) => {
          if (settings && (value === 'all' || value === 'mentions')) {
            save.mutate({ ...settings, [kind]: value })
          }
        }}
      >
        <FormControlLabel
          value="all"
          control={
            <Radio
              slotProps={{ input: { 'data-testid': `${kind}-all` } as object }}
            />
          }
          label={t('notifications.all')}
        />
        <FormControlLabel
          value="mentions"
          control={
            <Radio
              slotProps={{
                input: { 'data-testid': `${kind}-mentions` } as object
              }}
            />
          }
          label={t('notifications.mentions')}
        />
      </RadioGroup>
    </FormControl>
  )

  return (
    <Stack gap={2}>
      {choice('directMessages')}
      {choice('groups')}
      <FormControl component="fieldset" disabled={!settings || save.isPending}>
        <FormLabel component="legend">{t('notifications.events')}</FormLabel>
        {SWITCHES.map(key => (
          <FormControlLabel
            key={key}
            control={
              <Switch
                checked={settings?.[key] ?? false}
                slotProps={{
                  input: { 'data-testid': `rule-${key}` } as object
                }}
                onChange={(_event, checked) => {
                  if (settings) save.mutate({ ...settings, [key]: checked })
                }}
              />
            }
            label={t(`notifications.${key}`)}
          />
        ))}
      </FormControl>
      <FormControl component="fieldset">
        <FormLabel component="legend">
          {t('notifications.thisDevice')}
        </FormLabel>
        <FormControlLabel
          control={
            <Switch
              checked={isBrowserOn}
              disabled={
                saveDevice.isPending || device.permission === 'unsupported'
              }
              slotProps={{
                input: { 'data-testid': 'browser-notifications' } as object
              }}
              onChange={(_event, checked) => {
                saveDevice.mutate({
                  ...device.preferences,
                  browser: checked
                })
              }}
            />
          }
          label={t('notifications.browser')}
        />
        {device.permission === 'denied' ||
        device.permission === 'unsupported' ? (
          <Typography variant="caption" color="text.secondary" role="status">
            {t(`notifications.permission.${device.permission}`)}
          </Typography>
        ) : null}
        {app.notifications.syncWebPush && isBrowserOn ? (
          <Typography
            variant="caption"
            color="text.secondary"
            role="status"
            data-testid="closed-tab-notifications"
          >
            {t(
              isPushOn
                ? 'notifications.closedTab.on'
                : 'notifications.closedTab.off'
            )}
          </Typography>
        ) : null}
        <FormControlLabel
          control={
            <Switch
              checked={device.preferences.sound}
              disabled={saveDevice.isPending}
              slotProps={{
                input: { 'data-testid': 'notification-sound' } as object
              }}
              onChange={(_event, checked) => {
                saveDevice.mutate({ ...device.preferences, sound: checked })
              }}
            />
          }
          label={t('notifications.sound')}
        />
        <FormControlLabel
          control={
            <Switch
              checked={device.preferences.showText}
              disabled={saveDevice.isPending || !isBrowserOn}
              slotProps={{
                input: { 'data-testid': 'notification-text' } as object
              }}
              onChange={(_event, checked) => {
                saveDevice.mutate({ ...device.preferences, showText: checked })
              }}
            />
          }
          label={t('notifications.showText')}
        />
        {/* This device only: the calls still show in their room */}
        <FormControlLabel
          control={
            <Switch
              checked={doNotDisturb}
              slotProps={{
                input: { 'data-testid': 'do-not-disturb' } as object
              }}
              onChange={(_event, checked) => {
                saveDisplayPreferences({ doNotDisturb: checked })
                app.tracking.trackUiAction({
                  name: 'display_setting_changed',
                  setting: 'do_not_disturb',
                  value: String(checked),
                  input: 'pointer'
                })
              }}
            />
          }
          label={t('notifications.doNotDisturb')}
        />
      </FormControl>
    </Stack>
  )
}
