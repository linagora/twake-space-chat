import {
  type Encryption,
  type RestoreHistoryError,
  type SetUpRecoveryError,
  type SetUpRecoveryResult,
  type VerificationError,
  type VerifyDeviceError
} from '@/application/ports/Encryption'
import {
  type Device,
  type DeviceSecurity,
  type DeviceVerification
} from '@/domain/encryption'
import { type Result } from '@/domain/result'

export class InMemoryEncryption implements Encryption {
  readonly submittedKeys: string[] = []
  restoreCount = 0
  #security: DeviceSecurity
  readonly #validKey: string
  #hasRecovery: boolean
  readonly #restoreError: RestoreHistoryError | null

  constructor(options: {
    validKey: string
    security?: DeviceSecurity
    restoreError?: RestoreHistoryError
  }) {
    this.#validKey = options.validKey
    this.#hasRecovery = options.security?.hasKeyBackup ?? true
    this.#security = options.security ?? {
      isDeviceVerified: false,
      hasKeyBackup: true
    }
    this.#restoreError = options.restoreError ?? null
  }

  fetchDeviceSecurity(): Promise<DeviceSecurity> {
    return Promise.resolve(this.#security)
  }

  saveDeviceVerification(
    recoveryKey: string
  ): Promise<Result<VerifyDeviceError>> {
    this.submittedKeys.push(recoveryKey)
    if (recoveryKey !== this.#validKey) {
      return Promise.resolve({ ok: false, error: 'invalid_key' })
    }
    this.#security = { ...this.#security, isDeviceVerified: true }
    return Promise.resolve({ ok: true })
  }

  saveRecoverySetup(): Promise<SetUpRecoveryResult> {
    if (this.#hasRecovery) {
      return Promise.resolve({ ok: false, error: 'already_set_up' })
    }
    this.#hasRecovery = true
    this.#security = {
      isDeviceVerified: true,
      hasKeyBackup: true
    }
    return Promise.resolve({ ok: true, recoveryKey: this.#validKey })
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
    this.verification = { phase: 'waiting', emojis: [] }
    return Promise.resolve({ ok: true })
  }

  saveVerificationAccept(): Promise<Result<VerificationError>> {
    if (!this.verification) {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.verification = { phase: 'waiting', emojis: [] }
    return Promise.resolve({ ok: true })
  }

  saveEmojiComparison(isSame: boolean): Promise<Result<VerificationError>> {
    if (this.verification?.phase !== 'comparing') {
      return Promise.resolve({ ok: false, error: 'no_verification' })
    }
    this.comparisons.push(isSame)
    this.verification = { phase: isSame ? 'done' : 'cancelled', emojis: [] }
    if (isSame) this.#security = { ...this.#security, isDeviceVerified: true }
    return Promise.resolve({ ok: true })
  }

  /** The devices of the user: set by the tests, this one first. */
  devices: Device[] = []
  readonly removedDevices: string[] = []
  resetCount = 0

  fetchDevices(): Promise<readonly Device[]> {
    return Promise.resolve(this.devices)
  }

  saveDeviceRemoval(deviceId: string): Promise<Result<SetUpRecoveryError>> {
    this.removedDevices.push(deviceId)
    this.devices = this.devices.filter(device => device.id !== deviceId)
    return Promise.resolve({ ok: true })
  }

  saveIdentityReset(): Promise<SetUpRecoveryResult> {
    this.resetCount += 1
    this.#security = { isDeviceVerified: true, hasKeyBackup: true }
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

  saveVerificationCancel(): Promise<void> {
    this.verification = null
    return Promise.resolve()
  }
}
