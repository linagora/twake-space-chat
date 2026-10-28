import { useEffect, useMemo, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Alert, Button } from '@linagora/twake-mui'

import { type Device } from '@/domain/encryption'

import { useChatApp } from './chatAppContext'
import { seenDevicesOf } from './seenDevices'
import { useI18n } from './useI18n'

/**
 * « New device signed in. Was it you? » (DECISION.md D14): a device of the
 * account this browser has not seen. « No » goes to the devices, where it is
 * signed out.
 */
export function NewDeviceNotice(): ReactElement | null {
  const { t } = useI18n()
  const { app, userId } = useChatApp()
  const navigate = useNavigate()
  const seen = useMemo(() => seenDevicesOf(userId), [userId])
  const [devices, setDevices] = useState<readonly Device[]>([])
  const [isHidden, setIsHidden] = useState(false)

  useEffect(
    () => app.encryption.watchNewDevices(userId, seen, setDevices),
    [app, userId, seen]
  )

  if (isHidden || devices.length === 0) return null
  const answer = (wasMe: boolean): void => {
    app.encryption.answerNewDevices(seen, devices, wasMe, 'pointer')
    setIsHidden(true)
    if (!wasMe) void navigate('/settings/security')
  }
  return (
    <Alert
      severity="warning"
      role="alert"
      data-testid="new-device-notice"
      action={
        <>
          <Button
            color="inherit"
            size="small"
            data-testid="new-device-yes"
            onClick={() => {
              answer(true)
            }}
          >
            {t('security.newDeviceYes')}
          </Button>
          <Button
            color="inherit"
            size="small"
            data-testid="new-device-no"
            onClick={() => {
              answer(false)
            }}
          >
            {t('security.newDeviceNo')}
          </Button>
        </>
      }
    >
      {t('security.newDevice', {
        name: devices
          .map(device => device.name ?? t('devices.unnamed'))
          .join(', ')
      })}
    </Alert>
  )
}
