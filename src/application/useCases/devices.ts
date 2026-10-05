import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type SetUpRecoveryError
} from '@/application/ports/Encryption'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'
import { type Device } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export type FetchDevices = () => Promise<readonly Device[]>

export function makeFetchDevices(deps: {
  encryption: Encryption
}): FetchDevices {
  return () => deps.encryption.fetchDevices()
}

export type RemoveDevice = (
  deviceId: string,
  input: InputMethod
) => Promise<Result<SetUpRecoveryError>>

/** Signs another device of the user out. */
export function makeRemoveDevice(deps: {
  encryption: Encryption
  analytics: Analytics
}): RemoveDevice {
  const { encryption, analytics } = deps
  return async (deviceId, input) => {
    analytics.track({ name: 'device_removed', input })
    const result = await encryption.saveDeviceRemoval(deviceId)
    if (!result.ok) {
      analytics.track({ name: 'device_remove_failed', errorCode: result.error })
    }
    return result
  }
}

/**
 * `keySaved`: the vault (ToM, D14) keeps the new key; otherwise the user
 * must keep `recoveryKey`, or lose it with this device.
 */
export type ResetIdentityResult =
  | { ok: true; keySaved: true }
  | { ok: true; keySaved: false; recoveryKey: string }
  | { ok: false; error: SetUpRecoveryError }

export type ResetIdentity = (input: InputMethod) => Promise<ResetIdentityResult>

/** The last resort when no device and no key can unlock the account. */
export function makeResetIdentity(deps: {
  encryption: Encryption
  analytics: Analytics
  recoveryVault?: RecoveryVault
}): ResetIdentity {
  const { encryption, analytics, recoveryVault } = deps
  return async input => {
    analytics.track({ name: 'identity_reset_requested', input })
    const reset = await encryption.saveIdentityReset()
    if (!reset.ok) {
      analytics.track({ name: 'identity_reset_failed', errorCode: reset.error })
      return reset
    }
    const saved = recoveryVault
      ? await recoveryVault.saveRecoveryKey(reset.recoveryKey)
      : { ok: false }
    analytics.track({ name: 'identity_reset_succeeded', keySaved: saved.ok })
    return saved.ok
      ? { ok: true, keySaved: true }
      : { ok: true, keySaved: false, recoveryKey: reset.recoveryKey }
  }
}
