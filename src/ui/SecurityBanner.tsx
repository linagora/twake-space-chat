import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import { Alert, Button } from '@linagora/twake-mui'

import { VerifyDeviceDialog } from './VerifyDeviceDialog'
import { useChatApp } from './chatAppContext'
import { deviceSecurityQuery } from './queries'
import { useI18n } from './useI18n'

/** Tells when this device cannot read everything, and how to fix it. */
export function SecurityBanner(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [isOpen, setIsOpen] = useState(false)
  const { data: security } = useQuery(deviceSecurityQuery(app, accountKey))

  if (!security || security.isDeviceVerified) return null

  return (
    <>
      <Alert
        severity="warning"
        data-testid="security-banner"
        action={
          security.hasKeyBackup ? (
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                setIsOpen(true)
              }}
            >
              {t('security.verify')}
            </Button>
          ) : null
        }
      >
        {security.hasKeyBackup ? t('security.banner') : t('security.noBackup')}
      </Alert>
      <VerifyDeviceDialog
        open={isOpen}
        onClose={() => {
          setIsOpen(false)
        }}
      />
    </>
  )
}
