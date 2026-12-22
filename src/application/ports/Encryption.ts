import { type Device, type DeviceSecurity } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export type VerifyDeviceError =
  'invalid_key' | 'backup_not_ready' | 'request_failed'
export type VerificationError =
  'no_verification' | 'no_other_device' | 'request_failed'
export type RestoreHistoryError = 'no_key_backup' | 'request_failed'
export type TrustDeviceError =
  'identity_mismatch' | 'device_unsigned' | 'request_failed'
export type DiscardSessionError = 'not_encrypted' | 'request_failed'

export type SetUpRecoveryError =
  'already_set_up' | 'reauthentication_failed' | 'request_failed'

export type RemoveDeviceError = 'reauthentication_failed' | 'request_failed'

export type SetUpRecoveryResult =
  { ok: true; recoveryKey: string } | { ok: false; error: SetUpRecoveryError }

export interface Encryption {
  fetchDeviceSecurity(): Promise<DeviceSecurity>
  fetchOwnDeviceKey(): Promise<string | null>
  saveDeviceVerification(
    recoveryKey: string,
    options?: { createMissingBackup: boolean }
  ): Promise<Result<VerifyDeviceError>>
  fetchKeyOpensStorage(recoveryKey: string): Promise<boolean | null>
  createRecoveryKey(): Promise<string>
  saveRecoverySetup(recoveryKey: string): Promise<SetUpRecoveryResult>
  saveHistoryRestore(): Promise<Result<RestoreHistoryError>>
  fetchIdentityNeedsApproval(userId: string): Promise<boolean>
  fetchDevices(): Promise<readonly Device[]>
  saveDeviceRemoval(
    deviceIds: readonly string[]
  ): Promise<Result<RemoveDeviceError>>
  saveDeviceName(
    deviceId: string,
    name: string
  ): Promise<Result<'request_failed'>>
  saveDeviceBlock(
    deviceId: string,
    isBlocked: boolean
  ): Promise<Result<'request_failed'>>
  saveIdentityReset(): Promise<SetUpRecoveryResult>
  saveIdentityApproval(userId: string): Promise<Result<VerificationError>>
  subscribeIdentityChange(userId: string, listener: () => void): () => void
  fetchDeviceVerified(userId: string, deviceId: string): Promise<boolean>
  saveTrustedDevice(
    userId: string,
    deviceId: string,
    masterKey: string
  ): Promise<Result<TrustDeviceError>>
  saveSessionDiscard(roomId: string): Promise<Result<DiscardSessionError>>
}
