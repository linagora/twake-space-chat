import { type RecoveryVault } from '@/application/ports/RecoveryVault'
import { type Result } from '@/domain/result'

export class InMemoryRecoveryVault implements RecoveryVault {
  recoveryKey: string | null
  readonly #isFailing: boolean

  constructor(options: { recoveryKey?: string; isFailing?: boolean } = {}) {
    this.recoveryKey = options.recoveryKey ?? null
    this.#isFailing = options.isFailing ?? false
  }

  fetchRecoveryKey(): Promise<string | null> {
    return Promise.resolve(this.recoveryKey)
  }

  saveRecoveryKey(recoveryKey: string): Promise<Result<'request_failed'>> {
    if (this.#isFailing) {
      return Promise.resolve({ ok: false, error: 'request_failed' })
    }
    this.recoveryKey = recoveryKey
    return Promise.resolve({ ok: true })
  }
}
