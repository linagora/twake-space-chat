import { type DeviceSecurity } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export type VerifyDeviceError = 'invalid_key' | 'request_failed'
export type RestoreHistoryError = 'no_key_backup' | 'request_failed'

/**
 * - `already_set_up`: the account has a recovery key; replacing it would make
 *   the history of the other devices unreadable, so it is never done here.
 * - `reauthentication_failed`: the server asked the user to prove who they
 *   are again, and they did not (or the app cannot ask).
 */
export type SetUpRecoveryError =
  'already_set_up' | 'reauthentication_failed' | 'request_failed'

export type SetUpRecoveryResult =
  { ok: true; recoveryKey: string } | { ok: false; error: SetUpRecoveryError }

export interface Encryption {
  fetchDeviceSecurity(): Promise<DeviceSecurity>
  /**
   * Verifies this device with the recovery key of the account, and restores
   * the message history the key backup holds. `recoveryKey` is normalised.
   */
  saveDeviceVerification(
    recoveryKey: string
  ): Promise<Result<VerifyDeviceError>>
  /**
   * First use of an account: creates the cross-signing identity, the recovery
   * key and the key backup. The key is returned once, for the user to keep.
   */
  saveRecoverySetup(): Promise<SetUpRecoveryResult>
  /** Asks the key backup again for the keys of the messages not yet readable. */
  saveHistoryRestore(): Promise<Result<RestoreHistoryError>>
}
