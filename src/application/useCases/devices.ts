import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import {
  type Encryption,
  type RemoveDeviceError,
  type SetUpRecoveryError
} from '@/application/ports/Encryption'
import { type RecoveryVault } from '@/application/ports/RecoveryVault'
import { type Device } from '@/domain/encryption'
import { type Result } from '@/domain/result'

import { tracked } from './tracked'

export type FetchDevices = () => Promise<readonly Device[]>

export function makeFetchDevices(deps: {
  encryption: Pick<Encryption, 'fetchDevices'>
}): FetchDevices {
  return () => deps.encryption.fetchDevices()
}

export type RemoveDevice = (
  deviceIds: readonly string[],
  input: InputMethod
) => Promise<Result<RemoveDeviceError>>

/** Signs other devices of the user out: one, or all of them at once. */
export function makeRemoveDevice(deps: {
  encryption: Pick<Encryption, 'saveDeviceRemoval'>
  analytics: Analytics
}): RemoveDevice {
  const { encryption, analytics } = deps
  return (deviceIds, input) =>
    tracked(
      analytics,
      { name: 'device_removed', count: deviceIds.length, input },
      () => encryption.saveDeviceRemoval(deviceIds),
      errorCode => ({ name: 'device_remove_failed', errorCode })
    )
}

export type RenameDevice = (
  deviceId: string,
  name: string,
  input: InputMethod
) => Promise<Result<'request_failed'>>

export function makeRenameDevice(deps: {
  encryption: Pick<Encryption, 'saveDeviceName'>
  analytics: Analytics
}): RenameDevice {
  const { encryption, analytics } = deps
  return (deviceId, name, input) =>
    tracked(
      analytics,
      { name: 'device_renamed', input },
      () => encryption.saveDeviceName(deviceId, name.trim()),
      errorCode => ({ name: 'device_rename_failed', errorCode })
    )
}

export type BlockDevice = (
  deviceId: string,
  isBlocked: boolean,
  input: InputMethod
) => Promise<Result<'request_failed'>>

/** Stops (or resumes) sending message keys to a device of the user (D87). */
export function makeBlockDevice(deps: {
  encryption: Pick<Encryption, 'saveDeviceBlock'>
  analytics: Analytics
}): BlockDevice {
  const { encryption, analytics } = deps
  return (deviceId, isBlocked, input) =>
    tracked(
      analytics,
      { name: 'device_block_changed', isBlocked, input },
      () => encryption.saveDeviceBlock(deviceId, isBlocked),
      errorCode => ({ name: 'device_block_failed', errorCode })
    )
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
  encryption: Pick<Encryption, 'saveIdentityReset'>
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
    // The vault never replaces a key: the one of the old identity, which
    // opens nothing now, would be read by the next device
    await recoveryVault?.deleteRecoveryKey()
    const saved = recoveryVault
      ? await recoveryVault.saveRecoveryKey(reset.recoveryKey)
      : { ok: false }
    analytics.track({ name: 'identity_reset_succeeded', keySaved: saved.ok })
    return saved.ok
      ? { ok: true, keySaved: true }
      : { ok: true, keySaved: false, recoveryKey: reset.recoveryKey }
  }
}
