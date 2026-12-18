import { type OpenIdFetch } from '@/adapters/OpenIdFetch'
import { type AssistantSuggestions } from '@/application/ports/AssistantSuggestions'
import { isRecord } from '@/domain/json'
import { type Result } from '@/domain/result'

export class SideServiceAssistantSuggestions implements AssistantSuggestions {
  readonly #url: string
  readonly #openId: OpenIdFetch

  constructor(baseUrl: string, openId: OpenIdFetch) {
    this.#url = `${baseUrl}/assistants/me/suggestions`
    this.#openId = openId
  }

  async fetch(): Promise<boolean | null> {
    try {
      const response = await this.#openId.fetch(this.#url)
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
      const response = await this.#openId.fetch(this.#url, {
        method: 'PUT',
        body: { enabled }
      })
      return response.ok ? { ok: true } : { ok: false, error: 'request_failed' }
    } catch {
      return { ok: false, error: 'request_failed' }
    }
  }
}
