import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type RestoreHistoryError,
  type SetUpRecoveryResult,
  type VerifyDeviceError
} from '@/application/ports/Encryption'
import { normalizeRecoveryKey, type DeviceSecurity } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export type FetchDeviceSecurity = () => Promise<DeviceSecurity>

export function makeFetchDeviceSecurity(deps: {
  encryption: Encryption
}): FetchDeviceSecurity {
  return () => deps.encryption.fetchDeviceSecurity()
}

export type VerifyDeviceUseCaseError = 'empty_key' | VerifyDeviceError

export type VerifyDevice = (
  recoveryKey: string,
  input: InputMethod
) => Promise<Result<VerifyDeviceUseCaseError>>

/**
 * The one way to verify a device: the recovery key. Never reports a success
 * the encryption did not confirm.
 */
export function makeVerifyDevice(deps: {
  encryption: Encryption
  analytics: Analytics
}): VerifyDevice {
  const { encryption, analytics } = deps

  return async (recoveryKey, input) => {
    const method = 'recovery_key'
    analytics.track({ name: 'device_verification_submitted', method, input })

    const key = normalizeRecoveryKey(recoveryKey)
    const result: Result<VerifyDeviceUseCaseError> =
      key === null
        ? { ok: false, error: 'empty_key' }
        : await encryption.saveDeviceVerification(key)

    analytics.track(
      result.ok
        ? { name: 'device_verification_succeeded', method }
        : {
            name: 'device_verification_failed',
            method,
            errorCode: result.error
          }
    )
    return result
  }
}

export type RestoreHistory = (
  input: InputMethod
) => Promise<Result<RestoreHistoryError>>

/** The « ask for the key again » button of a message that cannot be read. */
export function makeRestoreHistory(deps: {
  encryption: Encryption
  analytics: Analytics
}): RestoreHistory {
  const { encryption, analytics } = deps

  return async input => {
    analytics.track({ name: 'history_restore_requested', input })
    const result = await encryption.saveHistoryRestore()
    analytics.track(
      result.ok
        ? { name: 'history_restore_succeeded' }
        : { name: 'history_restore_failed', errorCode: result.error }
    )
    return result
  }
}

export type SetUpRecovery = (input: InputMethod) => Promise<SetUpRecoveryResult>

/** Gives a new account its recovery key, so that its history is never lost. */
export function makeSetUpRecovery(deps: {
  encryption: Encryption
  analytics: Analytics
}): SetUpRecovery {
  const { encryption, analytics } = deps

  return async input => {
    analytics.track({ name: 'recovery_setup_requested', input })
    const result = await encryption.saveRecoverySetup(
      await encryption.createRecoveryKey()
    )
    analytics.track(
      result.ok
        ? { name: 'recovery_setup_succeeded' }
        : { name: 'recovery_setup_failed', errorCode: result.error }
    )
    return result
  }
}
