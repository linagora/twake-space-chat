import {
  type Encryption,
  type RestoreHistoryError,
  type VerifyDeviceError
} from '@/application/ports/Encryption'
import { type DeviceSecurity } from '@/domain/encryption'
import { type Result } from '@/domain/result'

export class InMemoryEncryption implements Encryption {
  readonly submittedKeys: string[] = []
  restoreCount = 0
  #security: DeviceSecurity
  readonly #validKey: string
  readonly #restoreError: RestoreHistoryError | null

  constructor(options: {
    validKey: string
    security?: DeviceSecurity
    restoreError?: RestoreHistoryError
  }) {
    this.#validKey = options.validKey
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

  saveHistoryRestore(): Promise<Result<RestoreHistoryError>> {
    this.restoreCount += 1
    return Promise.resolve(
      this.#restoreError
        ? { ok: false, error: this.#restoreError }
        : { ok: true }
    )
  }
}
