import {
  type Device,
  type DeviceSecurity,
  type DeviceVerification
} from '@/domain/encryption'
import { type Result } from '@/domain/result'

/**
 * `backup_not_ready`: the key opens the secret storage, but the account has
 * no key backup yet: another device is finishing the setup, try again soon.
 */
export type VerifyDeviceError =
  'invalid_key' | 'backup_not_ready' | 'request_failed'
/** `no_verification`: nothing in progress to act on. */
export type VerificationError = 'no_verification' | 'request_failed'
export type RestoreHistoryError = 'no_key_backup' | 'request_failed'
/** `identity_mismatch`: the user publishes another master key than told. */
export type TrustDeviceError = 'identity_mismatch' | 'request_failed'
/** `not_encrypted`: the room has no encryption, so no session to discard. */
export type DiscardSessionError = 'not_encrypted' | 'request_failed'

/**
 * - `already_set_up`: the account has a recovery key; replacing it would make
 *   the history of the other devices unreadable, so it is never done here.
 * - `reauthentication_failed`: the server asked the user to prove who they
 *   are again, and they did not (or the app cannot ask).
 */
export type SetUpRecoveryError =
  'already_set_up' | 'reauthentication_failed' | 'request_failed'

/** `reauthentication_failed`: as for `SetUpRecoveryError`. */
export type RemoveDeviceError = 'reauthentication_failed' | 'request_failed'

export type SetUpRecoveryResult =
  { ok: true; recoveryKey: string } | { ok: false; error: SetUpRecoveryError }

export interface Encryption {
  fetchDeviceSecurity(): Promise<DeviceSecurity>
  /** The public ed25519 key of this device (unpadded base64); null without crypto. */
  fetchOwnDeviceKey(): Promise<string | null>
  /**
   * Verifies this device with the recovery key of the account, and restores
   * the message history the key backup holds. `recoveryKey` is normalised.
   * `createMissingBackup`: the key opens the secret storage but the account
   * has no key backup (a setup cut short): make one rather than fail.
   */
  saveDeviceVerification(
    recoveryKey: string,
    options?: { createMissingBackup: boolean }
  ): Promise<Result<VerifyDeviceError>>
  /** A new recovery key, encoded for the user; nothing is set up yet. */
  createRecoveryKey(): Promise<string>
  /**
   * First use of an account: creates the cross-signing identity, the secret
   * storage opened by `recoveryKey` (made by `createRecoveryKey`, so that it
   * can be reserved in the vault first) and the key backup. The key is
   * returned once, for the user to keep.
   */
  saveRecoverySetup(recoveryKey: string): Promise<SetUpRecoveryResult>
  /** Asks the key backup again for the keys of the messages not yet readable. */
  saveHistoryRestore(): Promise<Result<RestoreHistoryError>>
  /** The verification with another device in progress, if any. */
  fetchVerification(): Promise<DeviceVerification | null>
  /** Calls the listener when a verification starts, moves or ends. */
  subscribeVerification(listener: () => void): () => void
  /**
   * Asks the other devices of the user (or one of them) to verify this
   * one, or that one when `deviceId` names another device.
   */
  saveVerificationRequest(
    deviceId: string | null
  ): Promise<Result<VerificationError>>
  saveVerificationAccept(): Promise<Result<VerificationError>>
  /** The user compared the emojis of both devices. */
  saveEmojiComparison(isSame: boolean): Promise<Result<VerificationError>>
  /** The user prefers the emojis to the QR code: start them. */
  saveEmojiStart(): Promise<Result<VerificationError>>
  /** The other device scanned the code: does it show a success? */
  saveScanConfirmation(isOk: boolean): Promise<Result<VerificationError>>
  /** This device scanned the code of the other one (its bytes). */
  saveScannedCode(code: Uint8Array): Promise<Result<VerificationError>>
  saveVerificationCancel(): Promise<void>
  /**
   * The identity of that user changed since this device first saw it: the
   * user should approve the new one (or verify the person again).
   */
  fetchIdentityNeedsApproval(userId: string): Promise<boolean>
  /** The devices of the user, this one first. */
  fetchDevices(): Promise<readonly Device[]>
  /**
   * Signs other devices out, all at once: the server may ask the user to
   * prove who they are, once.
   */
  saveDeviceRemoval(
    deviceIds: readonly string[]
  ): Promise<Result<RemoveDeviceError>>
  /** The name of a device of the user, seen by them only. */
  saveDeviceName(
    deviceId: string,
    name: string
  ): Promise<Result<'request_failed'>>
  /**
   * Starts the encryption of the account again: new identity, new recovery
   * key, new backup. Messages only the old keys can read are lost, and every
   * other device and person has to verify this account again.
   */
  saveIdentityReset(): Promise<SetUpRecoveryResult>
  saveIdentityApproval(userId: string): Promise<Result<VerificationError>>
  /**
   * Calls the listener when the identity or the devices of that user change
   * (a new device, a new master key); returns the unsubscribe function.
   */
  subscribeIdentityChange(userId: string, listener: () => void): () => void
  /**
   * Marks a device of another user verified without a verification flow,
   * on the word of a party trusted for it (ToM, for the assistant of the
   * user, D27): only if the master key the user publishes is `masterKey`.
   * A device already verified is left as it is.
   */
  saveTrustedDevice(
    userId: string,
    deviceId: string,
    masterKey: string
  ): Promise<Result<TrustDeviceError>>
  /**
   * Drops the session this device encrypts its messages to the room with:
   * the next message goes out with a new one, its key shared again with the
   * devices of the room. Nothing is sent to the room.
   */
  saveSessionDiscard(roomId: string): Promise<Result<DiscardSessionError>>
}
