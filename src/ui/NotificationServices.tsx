import { useState, type ReactElement } from 'react'

import { Button, List } from '@linagora/twake-mui'

import { type Device } from '@/domain/encryption'
import { SettingHelper } from '@/ds/SettingsSection/SettingsSection'
import { Stack } from '@/ds/Stack/Stack'

import { DeviceRow } from './DeviceRow'
import { useI18n } from './useI18n'

type Actions = Omit<Parameters<typeof DeviceRow>[0], 'device'>

/**
 * The sessions of the notification services of the phone (iOS NSE), folded
 * under a button: they cannot answer a verification, so they stay out of the
 * list of the devices. Rename, block and sign out remain, one by one.
 * Used by: SecuritySettings.
 */
export function NotificationServices({
  devices,
  ...actions
}: { devices: Device[] } & Actions): ReactElement | null {
  const { t } = useI18n()
  const [isOpen, setIsOpen] = useState(false)
  if (devices.length === 0) return null
  return (
    <Stack>
      <Button
        size="small"
        data-testid="notification-services-toggle"
        aria-expanded={isOpen}
        onClick={() => {
          setIsOpen(open => !open)
        }}
      >
        {t('devices.notificationServices')} ({devices.length})
      </Button>
      {isOpen ? (
        <>
          <SettingHelper>{t('devices.notificationServicesHelp')}</SettingHelper>
          <List disablePadding data-testid="notification-device-list">
            {devices.map(device => (
              <DeviceRow key={device.id} device={device} {...actions} />
            ))}
          </List>
        </>
      ) : null}
    </Stack>
  )
}
