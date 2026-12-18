import {
  type RecoveryVault,
  type SaveRecoveryKeyError
} from '@/application/ports/RecoveryVault'
import { isRecord, readText } from '@/domain/json'
import { type Result } from '@/domain/result'

import { tomRequest } from './tomRequest'

const RECOVERY_WORDS_PATH = '/_twake/recoveryWords'

export class TomRecoveryVault implements RecoveryVault {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string

  constructor(baseUrl: string, getAuthorizationHeader: () => string) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  #request(
    method: 'GET' | 'POST' | 'DELETE',
    body?: unknown
  ): Promise<Response> {
    return tomRequest(
      this.#baseUrl,
      this.#getAuthorizationHeader,
      RECOVERY_WORDS_PATH,
      { method, body }
    )
  }

  async fetchRecoveryKey(): Promise<string | null> {
    const response = await this.#request('GET')
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`ToM answered ${String(response.status)}`)
    const body: unknown = await response.json()
    const words = isRecord(body) ? readText(body, 'words') : null
    return words?.trim() ? words : null
  }

  async saveRecoveryKey(
    recoveryKey: string
  ): Promise<Result<SaveRecoveryKeyError>> {
    try {
      const response = await this.#request('POST', { words: recoveryKey })
      if (response.ok) return { ok: true }
      if (response.status === 409) return { ok: false, error: 'already_kept' }
      const kept = await this.fetchRecoveryKey()
      return {
        ok: false,
        error:
          kept !== null && kept !== recoveryKey
            ? 'already_kept'
            : 'request_failed'
      }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }

  async deleteRecoveryKey(): Promise<void> {
    await this.#request('DELETE').catch(() => null)
  }
}
