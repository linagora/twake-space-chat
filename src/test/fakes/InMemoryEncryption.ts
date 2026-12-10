import {
  type DiscardSessionError,
  type Encryption,
  type RestoreHistoryError,
  type RemoveDeviceError,
  type SetUpRecoveryError,
  type SetUpRecoveryResult,
  type TrustDeviceError,
  type VerificationError,
  type VerifyDeviceError
} from '@/application/ports/Encryption'
import { type Verification } from '@/application/ports/Verification'
import {
  type Device,
  type DeviceSecurity,
  type DeviceVerification,
  type UserTrust
} from '@/domain/encryption'
import { type Result } from '@/domain/result'

export class InMemoryEncryption implements Encryption, Verification {
  readonly submittedKeys: string[] = []
  restoreCount = 0
  /** Backups made for an account whose setup was cut short. */
  createdBackups = 0
  #security: DeviceSecurity
  readonly #validKey: string
  #hasRecovery: boolean
  readonly #restoreError: RestoreHistoryError | null

  readonly #setUpKey: string
  readonly #setUpError: SetUpRecoveryError | null
  #backupReadyAfter: number

  constructor(options: {
    validKey: string
    security?: DeviceSecurity
    restoreError?: RestoreHistoryError
    /** The key a setup makes; the valid one unless the tests say otherwise. */
    setUpKey?: string
    /** Makes every setup fail so, as a refused upload would. */
    setUpError?: SetUpRecoveryError
    /** The first verifications find no backup yet, as during a start race. */
    backupReadyAfter?: number
  }) {
    this.#backupReadyAfter = options.backupReadyAfter ?? 0
    this.#setUpError = options.setUpError ?? null
    this.#validKey = options.validKey
    this.#setUpKey = options.setUpKey ?? options.validKey
    this.#hasRecovery = options.security?.hasKeyBackup ?? true
    this.#security = options.security ?? {
      isDeviceVerified: false,
      hasKeyBackup: true,
      hasSecretStorage: true
    }
    this.#restoreError = options.restoreError ?? null
  }

  fetchOwnDeviceKey(): Promise<string | null> {
    return Promise.resolve('ed25519devicekey')
  }

  fetchDeviceSecurity(): Promise<DeviceSecurity> {
    return Promise.resolve(this.#security)
  }

  /** Read only, as the adapter: no key kept, the device never verified. */
  fetchKeyOpensStorage(recoveryKey: string): Promise<boolean | null> {
    return Promise.resolve(recoveryKey === this.#validKey)
  }

  saveDeviceVerification(
    recoveryKey: string,
    options?: { createMissingBackup: boolean }
  ): Promise<Result<VerifyDeviceError>> {
    this.submittedKeys.push(recoveryKey)
    if (recoveryKey !== this.#validKey) {
      return Promise.resolve({ ok: false, error: 'invalid_key' })
    }
    if (options?.createMissingBackup) {
      this.createdBackups += 1
      this.#backupReadyAfter = 0
    }
    if (this.#backupReadyAfter > 0) {
      this.#backupReadyAfter -= 1
      return Promise.resolve({ ok: false, error: 'backup_not_ready' })
    }
    this.#security = { ...this.#security, isDeviceVerified: true }
    return Promise.resolve({ ok: true })
  }

  createRecoveryKey(): Promise<string> {
    return Promise.resolve(this.#setUpKey)
  }

  saveRecoverySetup(recoveryKey: string): Promise<SetUpRecoveryResult> {
    if (this.#setUpError) {
      return Promise.resolve({ ok: false, error: this.#setUpError })
    }
    if (this.#hasRecovery) {
      return Promise.resolve({ ok: false, error: 'already_set_up' })
    }
    this.#hasRecovery = true
    this.#security = {
      isDeviceVerified: true,
      hasKeyBackup: true,
      hasSecretStorage: true
    }
    return Promise.resolve({ ok: true, recoveryKey })
  }

  saveHistoryRestore(): Promise<Result<RestoreHistoryError>> {
    this.restoreCount += 1
    return Promise.resolve(
      this.#restoreError
        ? { ok: false, error: this.#restoreError }
        : { ok: true }
    )
  }

  /** Set by the tests: the verification the other device shows. */
  verification: DeviceVerification | null = null
  readonly verificationRequests: (string | null)[] = []
  readonly comparisons: boolean[] = []

  fetchVerification(): Promise<DeviceVerification | null> {
    return Promise.resolve(this.verification)
  }

  subscribeVerification(): () => void {
    return () => undefined
  }

  saveVerificationRequest(
    deviceId: string | null
  ): Promise<Result<VerificationError>> {
    this.verificationRequests.push(deviceId)
    this.verification = { phase: 'waiting', emojis: [], qrCode: null }
    return Promise.resolve({ ok: true })
  }

  /** Set by the tests: what the user may do with each person. */
  readonly userTrust = new Map<string, UserTrust>()
  readonly personRequests: [string, string][] = []

  saveUserVerificationRequest(
    userId: string,
    roomId: string
  ): Promise<Result<VerificationError>> {
    this.personRequests.push([userId, roomId])
    this.verification = {
      phase: 'waiting',
      peer: userId,
      emojis: [],
      qrCode: null
    }
    return Promise.resolve({ ok: true })
  }

  fetchUserTrust(userId: string): Promise<UserTrust> {
    return Promise.resolve(this.userTrust.get(userId) ?? 'unverified')
  }

  saveVerificationAccept(): Promise<Result<VerificationError>> {
    if (!this.verification) {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.verification = { phase: 'waiting', emojis: [], qrCode: null }
    return Promise.resolve({ ok: true })
  }

  saveEmojiComparison(isSame: boolean): Promise<Result<VerificationError>> {
    if (this.verification?.phase !== 'comparing') {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.comparisons.push(isSame)
    this.verification = {
      phase: isSame ? 'done' : 'cancelled',
      emojis: [],
      qrCode: null
    }
    if (isSame) this.#security = { ...this.#security, isDeviceVerified: true }
    return Promise.resolve({ ok: true })
  }

  saveEmojiStart(): Promise<Result<VerificationError>> {
    if (
      this.verification?.phase !== 'showing_qr' &&
      this.verification?.phase !== 'choosing'
    ) {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.verification = { phase: 'waiting', emojis: [], qrCode: null }
    return Promise.resolve({ ok: true })
  }

  /** The codes this device scanned, for the tests. */
  readonly scannedCodes: Uint8Array[] = []

  saveScannedCode(code: Uint8Array): Promise<Result<VerificationError>> {
    if (
      this.verification?.phase !== 'showing_qr' &&
      this.verification?.phase !== 'choosing'
    ) {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.scannedCodes.push(code)
    this.verification = { phase: 'scanned', emojis: [], qrCode: null }
    return Promise.resolve({ ok: true })
  }

  saveScanConfirmation(isOk: boolean): Promise<Result<VerificationError>> {
    if (this.verification?.phase !== 'qr_scanned') {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.verification = {
      phase: isOk ? 'done' : 'cancelled',
      emojis: [],
      qrCode: null
    }
    if (isOk) this.#security = { ...this.#security, isDeviceVerified: true }
    return Promise.resolve({ ok: true })
  }

  /** The devices of the user: set by the tests, this one first. */
  devices: Device[] = []
  readonly removedDevices: string[] = []
  resetCount = 0

  fetchDevices(): Promise<readonly Device[]> {
    return Promise.resolve(this.devices)
  }

  saveDeviceRemoval(
    deviceIds: readonly string[]
  ): Promise<Result<RemoveDeviceError>> {
    this.removedDevices.push(...deviceIds)
    this.devices = this.devices.filter(device => !deviceIds.includes(device.id))
    return Promise.resolve({ ok: true })
  }

  saveDeviceName(
    deviceId: string,
    name: string
  ): Promise<Result<'request_failed'>> {
    this.devices = this.devices.map(device =>
      device.id === deviceId ? { ...device, name } : device
    )
    return Promise.resolve({ ok: true })
  }

  saveDeviceBlock(
    deviceId: string,
    isBlocked: boolean
  ): Promise<Result<'request_failed'>> {
    this.devices = this.devices.map(device =>
      device.id === deviceId ? { ...device, isBlocked } : device
    )
    return Promise.resolve({ ok: true })
  }

  saveIdentityReset(): Promise<SetUpRecoveryResult> {
    this.resetCount += 1
    this.#security = {
      isDeviceVerified: true,
      hasKeyBackup: true,
      hasSecretStorage: true
    }
    return Promise.resolve({
      ok: true,
      recoveryKey: `new-key-${String(this.resetCount)}`
    })
  }

  /** Users whose new identity waits for an approval: set by the tests. */
  readonly changedIdentities = new Set<string>()

  fetchIdentityNeedsApproval(userId: string): Promise<boolean> {
    return Promise.resolve(this.changedIdentities.has(userId))
  }

  saveIdentityApproval(userId: string): Promise<Result<VerificationError>> {
    this.changedIdentities.delete(userId)
    return Promise.resolve({ ok: true })
  }

  #identityListeners: { userId: string; listener: () => void }[] = []

  subscribeIdentityChange(userId: string, listener: () => void): () => void {
    const entry = { userId, listener }
    this.#identityListeners.push(entry)
    return () => {
      this.#identityListeners = this.#identityListeners.filter(
        other => other !== entry
      )
    }
  }

  /** For the tests: the identity or the devices of that user changed. */
  changeIdentity(userId: string): void {
    for (const entry of this.#identityListeners) {
      if (entry.userId === userId) entry.listener()
    }
  }

  saveVerificationCancel(): Promise<void> {
    this.verification = null
    return Promise.resolve()
  }

  /** The master keys the other users publish, as set by the tests. */
  readonly masterKeys = new Map<string, string>()
  readonly trustedDevices: { userId: string; deviceId: string }[] = []
  /** The devices (`userId/deviceId`) their owner did not sign. */
  readonly unsignedDevices = new Set<string>()

  fetchDeviceVerified(userId: string, deviceId: string): Promise<boolean> {
    return Promise.resolve(
      this.trustedDevices.some(
        device => device.userId === userId && device.deviceId === deviceId
      )
    )
  }

  saveTrustedDevice(
    userId: string,
    deviceId: string,
    masterKey: string
  ): Promise<Result<TrustDeviceError>> {
    const published = this.masterKeys.get(userId)
    if (published !== undefined && published !== masterKey) {
      return Promise.resolve({ ok: false, error: 'identity_mismatch' })
    }
    if (this.unsignedDevices.has(`${userId}/${deviceId}`)) {
      return Promise.resolve({ ok: false, error: 'device_unsigned' })
    }
    const isTrusted = this.trustedDevices.some(
      device => device.userId === userId && device.deviceId === deviceId
    )
    if (!isTrusted) this.trustedDevices.push({ userId, deviceId })
    return Promise.resolve({ ok: true })
  }

  /** The encrypted rooms, as set by the tests, and the sessions dropped. */
  readonly encryptedRooms = new Set<string>()
  readonly discardedSessions: string[] = []

  saveSessionDiscard(roomId: string): Promise<Result<DiscardSessionError>> {
    if (!this.encryptedRooms.has(roomId)) {
      return Promise.resolve({ ok: false, error: 'not_encrypted' })
    }
    this.discardedSessions.push(roomId)
    return Promise.resolve({ ok: true })
  }
}
