import { type AssistantSuggestions } from '@/application/ports/AssistantSuggestions'
import { isRecord } from '@/domain/json'
import { type Result } from '@/domain/result'

import { tomRequest } from './tomRequest'

const PATH = '/_twake/v1/bots/me/suggestions'

/**
 * `bots/me/suggestions` of ToM (D137): `{ enabled }`, which ToM reads and
 * turns at the harness for the user. A 404 says there are no suggestions
 * there (Hermes, bots off).
 */
export class TomAssistantSuggestions implements AssistantSuggestions {
  readonly #baseUrl: string
  readonly #getAuthorizationHeader: () => string

  constructor(baseUrl: string, getAuthorizationHeader: () => string) {
    this.#baseUrl = baseUrl
    this.#getAuthorizationHeader = getAuthorizationHeader
  }

  async fetch(): Promise<boolean | null> {
    try {
      const response = await tomRequest(
        this.#baseUrl,
        this.#getAuthorizationHeader,
        PATH
      )
      if (!response.ok) return null
      const body: unknown = await response.json()
      return isRecord(body) && typeof body.enabled === 'boolean'
        ? body.enabled
        : null
    } catch {
      return null
    }
  }

  async save(enabled: boolean): Promise<Result<'request_failed'>> {
    try {
      const response = await tomRequest(
        this.#baseUrl,
        this.#getAuthorizationHeader,
        PATH,
        { method: 'PUT', body: { enabled } }
      )
      return response.ok ? { ok: true } : { ok: false, error: 'request_failed' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
