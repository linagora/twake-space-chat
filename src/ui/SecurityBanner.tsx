import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { Cross, Icon } from '@linagora/twake-icons'
import { Alert, Button } from '@linagora/twake-mui'

import { isEmbedded } from '@/app/embedSignIn'
import { type UnlockDeviceOutcome } from '@/application/useCases/unlockDevice'
import { STORAGE_KEYS } from '@/domain/extensions'
import { IconAction } from '@/ds/IconAction/IconAction'

import { NewDeviceNotice } from './NewDeviceNotice'
import { VerifyDeviceDialog } from './VerifyDeviceDialog'
import { useChatApp } from './chatAppContext'
import { deviceSecurityQuery, refreshAccount } from './queries'
import { useI18n } from './useI18n'

// One unlock per account and page: React StrictMode runs effects twice
/** An unlock this fast, as on each reload of a verified device, shows nothing. */
const UNLOCKING_DELAY_MS = 1500

/** Whether the user closed the warning of this account on this device. */
function readDismissed(accountKey: string): boolean {
  try {
    return (
      localStorage.getItem(STORAGE_KEYS.verifyBannerDismissed + accountKey) ===
      'true'
    )
  } catch {
    return false
  }
}

const unlocks = new Map<string, Promise<UnlockDeviceOutcome | null>>()

/**
 * Unlocks the device with the key the vault keeps (DECISION.md D14), and
 * tells when this device still cannot read everything, and how to fix it.
 */
export function SecurityBanner(): ReactElement {
  return (
    <>
      <DeviceBanner />
      <NewDeviceNotice />
    </>
  )
}

function DeviceBanner(): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const [isDismissed, setIsDismissed] = useState(() =>
    readDismissed(accountKey)
  )
  const [outcome, setOutcome] = useState<UnlockDeviceOutcome | null>(null)
  const [isUnlocking, setIsUnlocking] = useState(
    app.encryption.unlockDevice !== null
  )
  const [isUnlockingLong, setIsUnlockingLong] = useState(false)
  const { data: security } = useQuery(deviceSecurityQuery(app, accountKey))

  useEffect(() => {
    if (!isUnlocking) return
    const timer = setTimeout(() => {
      setIsUnlockingLong(true)
    }, UNLOCKING_DELAY_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [isUnlocking])

  useEffect(() => {
    let isCurrent = true
    const run = async (): Promise<void> => {
      if (!unlocks.has(accountKey)) {
        unlocks.set(
          accountKey,
          app.encryption.unlockDevice
            ? app.encryption.unlockDevice().catch(() => null)
            : Promise.resolve(null)
        )
      }
      const result = await unlocks.get(accountKey)
      // The messages can be read now: show them, and the state of the
      // device read after the unlock, never the one read before it
      await refreshAccount(queryClient, accountKey)
      if (!isCurrent) return
      setOutcome(result ?? null)
      setIsUnlocking(false)
    }
    void run()
    return () => {
      isCurrent = false
    }
  }, [app, accountKey, queryClient])

  if (outcome?.status === 'set_up_not_saved') {
    return (
      <Alert severity="error" role="alert" data-testid="keep-recovery-key">
        <strong>{t('security.keepKeyTitle')}</strong> {t('security.keepKey')}{' '}
        <code>{outcome.recoveryKey}</code>
      </Alert>
    )
  }
  if (
    outcome?.status === 'verified_from_vault' ||
    outcome?.status === 'set_up'
  ) {
    // Nothing to see: announced to screen readers only
    return (
      <span
        role="status"
        className="u-visuallyhidden"
        data-testid="device-unlocked"
      >
        {t('security.done')}
      </span>
    )
  }
  if (!security || security.isDeviceVerified || isDismissed) return null
  if (isUnlocking) {
    if (!isUnlockingLong) return null
    return (
      <Alert severity="info" role="status" data-testid="unlocking">
        {t('security.unlocking')}
      </Alert>
    )
  }

  return (
    <>
      <Alert
        severity="warning"
        data-testid="security-banner"
        action={
          <>
            {security.hasKeyBackup || security.hasSecretStorage ? (
              <Button
                color="inherit"
                size="small"
                data-testid="security-banner-verify"
                onClick={() => {
                  setIsOpen(true)
                }}
              >
                {t('security.verify')}
              </Button>
            ) : isEmbedded() ? null : (
              // No device and no key can unlock the account: the reset of its
              // identity, confirmed in its section, is the only way out
              <Button
                color="inherit"
                size="small"
                data-testid="security-banner-reset"
                onClick={() => {
                  void navigate('/settings/security')
                }}
              >
                {t('security.reset')}
              </Button>
            )}
            <IconAction
              size="small"
              color="inherit"
              label={t('security.dismiss')}
              data-testid="security-banner-dismiss"
              onClick={() => {
                try {
                  localStorage.setItem(
                    STORAGE_KEYS.verifyBannerDismissed + accountKey,
                    'true'
                  )
                } catch {
                  // No storage: closed until the next start
                }
                setIsDismissed(true)
              }}
            >
              <Icon icon={Cross} />
            </IconAction>
          </>
        }
      >
        {security.hasKeyBackup || security.hasSecretStorage
          ? t('security.banner')
          : t('security.noBackup')}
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
