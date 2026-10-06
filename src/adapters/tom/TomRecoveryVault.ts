import {
  type RecoveryVault,
  type SaveRecoveryKeyError
} from '@/application/ports/RecoveryVault'
import { type Result } from '@/domain/result'

const REQUEST_TIMEOUT_MS = 15_000
const RECOVERY_WORDS_PATH = '/_twake/recoveryWords'

/**
 * The recovery key kept by the ToM server, at the endpoint and in the shape
 * Twake Chat uses (`{ words }`), so that both clients share it.
 */
export class TomRecoveryVault implements RecoveryVault {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string | null

  constructor(baseUrl: string, getAuthorizationHeader: () => string | null) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  #request(
    method: 'GET' | 'POST' | 'DELETE',
    body?: unknown
  ): Promise<Response> {
    return fetch(`${this.#baseUrl}${RECOVERY_WORDS_PATH}`, {
      method,
      headers: {
        'content-type': 'application/json',
        authorization: this.#getAuthorizationHeader() ?? ''
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  }

  async fetchRecoveryKey(): Promise<string | null> {
    const response = await this.#request('GET')
    // 404 « User has no recovery sentence »: the account has no key yet.
    // Anything else (rate limit, outage) is not an answer
    if (response.status === 404) return null
    if (!response.ok) throw new Error(`ToM answered ${String(response.status)}`)
    const body: unknown = await response.json()
    const words =
      typeof body === 'object' && body !== null && 'words' in body
        ? body.words
        : null
    return typeof words === 'string' && words !== '' ? words : null
  }

  async saveRecoveryKey(
    recoveryKey: string
  ): Promise<Result<SaveRecoveryKeyError>> {
    try {
      const response = await this.#request('POST', { words: recoveryKey })
      if (response.ok) return { ok: true }
      // 409 « User already has recovery words »: another device kept its
      // key first; ToM never replaces it. Two keys posted at the same
      // moment make ToM fail instead (unique constraint): the vault says
      // whose key stayed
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
