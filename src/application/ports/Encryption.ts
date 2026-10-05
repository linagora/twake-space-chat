import { type DeviceSecurity } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export type VerifyDeviceError = 'invalid_key' | 'request_failed'
export type RestoreHistoryError = 'no_key_backup' | 'request_failed'

export interface Encryption {
  fetchDeviceSecurity(): Promise<DeviceSecurity>
  /**
   * Verifies this device with the recovery key of the account, and restores
   * the message history the key backup holds. `recoveryKey` is normalised.
   */
  saveDeviceVerification(
    recoveryKey: string
  ): Promise<Result<VerifyDeviceError>>
  /** Asks the key backup again for the keys of the messages not yet readable. */
  saveHistoryRestore(): Promise<Result<RestoreHistoryError>>
}
