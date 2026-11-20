import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import { FormControlLabel, Switch } from '@linagora/twake-mui'

import {
  type NotificationPreferences,
  type NotificationSettings as Levels
} from '@/domain/notifications'
import { useDense } from '@/ds/Density/Density'
import { ProfileChoices } from '@/ds/ProfileCard/ProfileCard'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'

import { NotificationScheduleSection } from './NotificationScheduleSection'
import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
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
  const size = useDense() ? 'small' : 'medium'
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const labelId = useId()
  const queryKey = chatKeys.notificationSettings(accountKey)
  const { data: settings } = useQuery({
    queryKey,
    queryFn: () => app.notifications.fetchNotificationSettings()
  })
  const save = useMutation({
    mutationFn: (next: Levels) =>
      app.notifications.saveNotificationSettings(next, 'pointer'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey })
  })

  const [device, setDevice] = useState(() =>
    app.notifications.fetchNotificationDevice()
  )
  const webPushKey = chatKeys.webPush(accountKey)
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
        callBody: t('call.isCalling'),
        callAnswer: t('call.joinTitle'),
        callDecline: t('call.decline'),
        assistantBody: t('notifications.pushAssistantRequest')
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
        callBody: t('call.isCalling'),
        callAnswer: t('call.joinTitle'),
        callDecline: t('call.decline'),
        assistantBody: t('notifications.pushAssistantRequest')
      })) ?? false,
    enabled: app.notifications.syncWebPush !== null
  })

  // On by default (D71), but nothing shows before the browser allows it
  const isBrowserOn =
    device.preferences.browser && device.permission === 'granted'

  const choice = (kind: Kind): ReactElement => (
    <SettingsSection
      id={`${labelId}-${kind}`}
      title={t(`notifications.${kind}`)}
    >
      <ProfileChoices
        labelledBy={`${labelId}-${kind}`}
        value={settings?.[kind] ?? 'all'}
        disabled={!settings || save.isPending}
        choices={(['all', 'mentions'] as const).map(level => ({
          value: level,
          label: t(`notifications.${level}`),
          testId: `${kind}-${level}`
        }))}
        onChange={value => {
          if (settings && (value === 'all' || value === 'mentions')) {
            save.mutate({ ...settings, [kind]: value })
          }
        }}
      />
    </SettingsSection>
  )

  return (
    <>
      {choice('directMessages')}
      {choice('groups')}
      <SettingsSection title={t('notifications.events')}>
        {SWITCHES.map(key => (
          <FormControlLabel
            key={key}
            disabled={!settings || save.isPending}
            control={
              <Switch
                size={size}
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
      </SettingsSection>
      <NotificationScheduleSection />
      <SettingsSection title={t('notifications.thisDevice')}>
        <FormControlLabel
          control={
            <Switch
              size={size}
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
          <SettingHelper role="status">
            {t(`notifications.permission.${device.permission}`)}
          </SettingHelper>
        ) : null}
        {app.notifications.syncWebPush && isBrowserOn ? (
          <SettingHelper role="status" data-testid="closed-tab-notifications">
            {t(
              isPushOn
                ? 'notifications.closedTab.on'
                : 'notifications.closedTab.off'
            )}
          </SettingHelper>
        ) : null}
        <FormControlLabel
          control={
            <Switch
              size={size}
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
              size={size}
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
      </SettingsSection>
    </>
  )
}
