import { type VerificationError } from '@/application/ports/Encryption'
import { type DeviceVerification, type UserTrust } from '@/domain/encryption'
import { type Result } from '@/domain/result'

/**
 * Verification of this device by another one of the user (QR code, emojis),
 * or of a person by emojis.
 */
export interface Verification {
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
  /** Asks that person, in the direct room `roomId`, to compare emojis. */
  saveUserVerificationRequest(
    userId: string,
    roomId: string
  ): Promise<Result<VerificationError>>
  /** Whether that person is verified by cross-signing, and can be. */
  fetchUserTrust(userId: string): Promise<UserTrust>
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
}
