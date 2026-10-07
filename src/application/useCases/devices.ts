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
  deviceIds: readonly string[],
  input: InputMethod
) => Promise<Result<SetUpRecoveryError>>

/** Signs other devices of the user out: one, or all of them at once. */
export function makeRemoveDevice(deps: {
  encryption: Encryption
  analytics: Analytics
}): RemoveDevice {
  const { encryption, analytics } = deps
  return async (deviceIds, input) => {
    analytics.track({ name: 'device_removed', count: deviceIds.length, input })
    const result = await encryption.saveDeviceRemoval(deviceIds)
    if (!result.ok) {
      analytics.track({ name: 'device_remove_failed', errorCode: result.error })
    }
    return result
  }
}

export type RenameDevice = (
  deviceId: string,
  name: string,
  input: InputMethod
) => Promise<Result<'request_failed'>>

export function makeRenameDevice(deps: {
  encryption: Encryption
  analytics: Analytics
}): RenameDevice {
  const { encryption, analytics } = deps
  return (deviceId, name, input) => {
    analytics.track({ name: 'device_renamed', input })
    return encryption.saveDeviceName(deviceId, name.trim())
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
