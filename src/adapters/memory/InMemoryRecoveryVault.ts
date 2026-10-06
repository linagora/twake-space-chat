import {
  type RecoveryVault,
  type SaveRecoveryKeyError
} from '@/application/ports/RecoveryVault'
import { type Result } from '@/domain/result'

export class InMemoryRecoveryVault implements RecoveryVault {
  recoveryKey: string | null
  readonly #isFailing: boolean

  constructor(options: { recoveryKey?: string; isFailing?: boolean } = {}) {
    this.recoveryKey = options.recoveryKey ?? null
    this.#isFailing = options.isFailing ?? false
  }

  fetchRecoveryKey(): Promise<string | null> {
    if (this.#isFailing) return Promise.reject(new Error('Vault down'))
    return Promise.resolve(this.recoveryKey)
  }

  saveRecoveryKey(recoveryKey: string): Promise<Result<SaveRecoveryKeyError>> {
    if (this.#isFailing) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    // As ToM: the first key kept stays
    if (this.recoveryKey !== null && this.recoveryKey !== recoveryKey) {
      return Promise.resolve({ ok: false, error: 'already_kept' })
    }
    this.recoveryKey = recoveryKey
    return Promise.resolve({ ok: true })
  }

  deleteRecoveryKey(): Promise<void> {
    this.recoveryKey = null
    return Promise.resolve()
  }
}
