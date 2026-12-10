import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type RestoreHistoryError,
  type SetUpRecoveryResult,
  type VerifyDeviceError
} from '@/application/ports/Encryption'
import { normalizeKeyOrPhrase, type DeviceSecurity } from '@/domain/encryption'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type FetchDeviceSecurity = () => Promise<DeviceSecurity>

export function makeFetchDeviceSecurity(deps: {
  encryption: Pick<Encryption, 'fetchDeviceSecurity'>
}): FetchDeviceSecurity {
  return () => deps.encryption.fetchDeviceSecurity()
}

export type FetchDeviceVerified = (
  userId: string,
  deviceId: string
) => Promise<boolean>

export function makeFetchDeviceVerified(deps: {
  encryption: Pick<Encryption, 'fetchDeviceVerified'>
}): FetchDeviceVerified {
  return (userId, deviceId) =>
    deps.encryption.fetchDeviceVerified(userId, deviceId)
}

export type VerifyDeviceUseCaseError = 'empty_key' | VerifyDeviceError

export type VerifyDevice = (
  recoveryKey: string,
  input: InputMethod
) => Promise<Result<VerifyDeviceUseCaseError>>

/**
 * The one way to verify a device: the recovery key or the Security Phrase. Never reports a success
 * the encryption did not confirm. An account without a key backup gets one:
 * the key opens the secret storage, nothing else would make it.
 */
export function makeVerifyDevice(deps: {
  encryption: Pick<Encryption, 'fetchDeviceSecurity' | 'saveDeviceVerification'>
  analytics: Analytics
}): VerifyDevice {
  const { encryption, analytics } = deps

  return (recoveryKey, input) => {
    const method = 'recovery_key'
    return tracked(
      analytics,
      { name: 'device_verification_submitted', method, input },
      async (): Promise<Result<VerifyDeviceUseCaseError>> => {
        const key = normalizeKeyOrPhrase(recoveryKey)
        return key === null
          ? { ok: false, error: 'empty_key' }
          : encryption.saveDeviceVerification(key, {
              createMissingBackup: true
            })
      },
      errorCode => ({ name: 'device_verification_failed', method, errorCode }),
      () => ({ name: 'device_verification_succeeded', method })
    )
  }
}

export type RestoreHistory = (
  input: InputMethod
) => Promise<Result<RestoreHistoryError>>

/** The « ask for the key again » button of a message that cannot be read. */
export function makeRestoreHistory(deps: {
  encryption: Pick<Encryption, 'saveHistoryRestore'>
  analytics: Analytics
}): RestoreHistory {
  const { encryption, analytics } = deps

  return input =>
    tracked(
      analytics,
      { name: 'history_restore_requested', input },
      () => encryption.saveHistoryRestore(),
      errorCode => ({ name: 'history_restore_failed', errorCode }),
      () => ({ name: 'history_restore_succeeded' })
    )
}

export type SetUpRecovery = (input: InputMethod) => Promise<SetUpRecoveryResult>

/** Gives a new account its recovery key, so that its history is never lost. */
export function makeSetUpRecovery(deps: {
  encryption: Pick<Encryption, 'createRecoveryKey' | 'saveRecoverySetup'>
  analytics: Analytics
}): SetUpRecovery {
  const { encryption, analytics } = deps

  return input =>
    tracked(
      analytics,
      { name: 'recovery_setup_requested', input },
      async () =>
        encryption.saveRecoverySetup(await encryption.createRecoveryKey()),
      errorCode => ({ name: 'recovery_setup_failed', errorCode }),
      () => ({ name: 'recovery_setup_succeeded' })
    )
}
