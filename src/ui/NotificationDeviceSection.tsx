import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Button, FormControlLabel, Switch } from '@linagora/twake-mui'

import { type NotificationPreferences } from '@/domain/notifications'
import { useDense } from '@/ds/Density/Density'
import {
  SettingHelper,
  SettingsSection
} from '@/ds/SettingsSection/SettingsSection'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'
import { useI18n } from './useI18n'
import { useSyncWebPush } from './useSyncWebPush'
import { useUnblockSteps } from './useUnblockSteps'

/**
 * The « This device » section of the notification settings: browser switch,
 * steps when the browser blocks, test button, closed-tab line, sound and text.
 * Owns the device preferences and the web push sync, which only it reads.
 * Used by: NotificationSettings.
 */
export function NotificationDeviceSection(): ReactElement {
  const { t } = useI18n()
  const syncWebPush = useSyncWebPush()
  const size = useDense() ? 'small' : 'medium'
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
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
      const isOn = await syncWebPush()
      queryClient.setQueryData(webPushKey, isOn ?? false)
      return saved
    },
    onSuccess: setDevice
  })
  // Whether a closed tab notifies: what the sync of this device says
  const { data: isPushOn } = useQuery({
    queryKey: webPushKey,
    queryFn: async () => (await syncWebPush()) ?? false,
    enabled: app.notifications.syncWebPush !== null
  })

  // On by default (D71), but nothing shows before the browser allows it
  const isBrowserOn =
    device.preferences.browser && device.permission === 'granted'

  return (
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
      <DeviceStatus
        permission={device.permission}
        isBrowserOn={isBrowserOn}
        isPushOn={isPushOn}
      />
      {isBrowserOn ? <TestNotification /> : null}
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
  )
}

/**
 * A button that shows a system notification right away, and what to expect.
 * Used by: NotificationDeviceSection, once the browser notifies.
 */
function TestNotification(): ReactElement {
  const { t } = useI18n()
  const size = useDense() ? 'small' : 'medium'
  const { app } = useChatApp()
  return (
    <>
      <Button
        variant="outlined"
        size={size}
        data-testid="notification-test"
        onClick={() => {
          void app.notifications.showTestNotification(
            t('notifications.test.title'),
            t('notifications.test.body')
          )
        }}
      >
        {t('notifications.test.button')}
      </Button>
      <SettingHelper>{t('notifications.test.help')}</SettingHelper>
    </>
  )
}

/**
 * The helper lines under the browser switch: how to unblock, no support, and
 * whether a closed tab notifies.
 * Used by: NotificationDeviceSection.
 */
function DeviceStatus({
  permission,
  isBrowserOn,
  isPushOn
}: {
  permission: string
  isBrowserOn: boolean
  isPushOn: boolean | undefined
}): ReactElement {
  const { t } = useI18n()
  const unblockSteps = useUnblockSteps()
  const { app } = useChatApp()
  return (
    <>
      {permission === 'denied' ? (
        <SettingHelper role="status">{unblockSteps}</SettingHelper>
      ) : null}
      {permission === 'unsupported' ? (
        <SettingHelper role="status">
          {t('notifications.permission.unsupported')}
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
    </>
  )
}
