import { type VerificationError } from '@/application/ports/Encryption'
import { type DeviceVerification, type UserTrust } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export interface Verification {
  fetchVerification(): Promise<DeviceVerification | null>
  subscribeVerification(listener: () => void): () => void
  saveVerificationRequest(
    deviceId: string | null
  ): Promise<Result<VerificationError>>
  saveUserVerificationRequest(
    userId: string,
    roomId: string
  ): Promise<Result<VerificationError>>
  fetchUserTrust(userId: string): Promise<UserTrust>
  saveVerificationAccept(): Promise<Result<VerificationError>>
  saveEmojiComparison(isSame: boolean): Promise<Result<VerificationError>>
  saveEmojiStart(): Promise<Result<VerificationError>>
  saveScanConfirmation(isOk: boolean): Promise<Result<VerificationError>>
  saveScannedCode(code: Uint8Array): Promise<Result<VerificationError>>
  saveVerificationCancel(): Promise<void>
}
